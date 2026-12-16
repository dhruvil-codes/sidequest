import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../app.js';
import { loadConfig } from '../config.js';
import { PerUserSemaphore } from '../context/concurrency.js';
import { DemoContextDevClient } from '../context/demoClient.js';
import { LiveContextDevClient } from '../context/liveClient.js';
import {
  canonicalizeUrl,
  deduplicateCandidateUrls,
} from '../domain/urlDedup.js';

const TEST_ORIGIN = 'http://localhost:3000';
const TEST_DATA_KEY_HEX = 'b1b2c3d4e5f60718293a4b5c6d7e8f90b1b2c3d4e5f60718293a4b5c6d7e8f90';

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

describe('Discovery Engine, URL Dedup, Caps, Brand Cache, Concurrency & Settings', () => {
  it('canonicalizes and deduplicates UTM / fragment / trailing-slash URLs before scraping', () => {
    const urls = [
      'https://builders.mozilla.org/grants/open-ai-tooling/',
      'https://builders.mozilla.org/grants/open-ai-tooling?utm_source=x&ref=hn#top',
      'https://devpost.com/hackathons/agentic-web-sprint?b=2&a=1',
      'https://devpost.com/hackathons/agentic-web-sprint?a=1&b=2&utm_medium=email',
      'http://insecure.example.org/drop',
    ];
    const deduped = deduplicateCandidateUrls(urls);
    expect(deduped.map((d) => d.canonicalUrl)).toEqual([
      'https://builders.mozilla.org/grants/open-ai-tooling',
      'https://devpost.com/hackathons/agentic-web-sprint?a=1&b=2',
    ]);
    expect(canonicalizeUrl('https://EXAMPLE.ORG/path/?utm_campaign=test')).toBe(
      'https://example.org/path'
    );
  });

  it('caps per-user concurrency strictly at <= 2 in-flight Context.dev calls under 8-way stress', async () => {
    const sem = new PerUserSemaphore(2);
    let current = 0;
    let peak = 0;

    await Promise.all(
      Array.from({ length: 8 }, () =>
        sem.run('uid_stress', async () => {
          current += 1;
          peak = Math.max(peak, current);
          await new Promise((r) => setTimeout(r, 20));
          current -= 1;
        })
      )
    );

    expect(peak).toBeLessThanOrEqual(2);
    expect(sem.getMaxObserved('uid_stress')).toBeLessThanOrEqual(2);
    expect(sem.getInFlight('uid_stress')).toBe(0);
  });

  it('enforces setup scan <=12 scrapes, filters expired/closed/undated, caches brands, and enforces <=5 refresh scrapes', async () => {
    const ctx = createApp({ config: makeTestConfig() });
    const demoClient = ctx.contextClient as DemoContextDevClient;

    try {
      const agent = await signInDemoAgent(ctx.app);

      // Run synchronous setup scan (wait: true)
      const scanRes = await agent
        .post('/api/setup/scan')
        .set('Origin', TEST_ORIGIN)
        .send({
          profileUrl: 'github.com/maya-chen',
          opportunityTypes: ['grant', 'startup_credits', 'hackathon', 'fellowship', 'bounty'],
          builderStage: 'solo_indie',
          region: 'Global / Remote',
          wait: true,
        })
        .expect(200);

      expect(scanRes.body.scan.status).toBe('completed');
      // 2-stage v2A discovery: 1 profile scrape (1 cr) + 4 search queries (4 cr) + Top 6 Stage-2 scrapes (30 cr) = 35 cr (<= 45 cr)
      expect(scanRes.body.scan.resultCount).toBe(6);
      expect(demoClient.counters.scrapeCalls).toBe(7);
      expect(demoClient.counters.searchCalls).toBe(4);
      expect(demoClient.semaphore.getMaxObserved((await agent.get('/api/me')).body.account.uid)).toBeLessThanOrEqual(2);

      // Verify zero expired/closed/undated listings in feed and credit budget <= 45 cr
      const feedRes = await agent.get('/api/opportunities?tab=for_you').expect(200);
      expect(feedRes.body.items.length).toBe(6);
      expect(feedRes.body.totalMatchedValueUsd).toBeGreaterThan(0);
      expect(850 - feedRes.body.usage.creditsRemaining).toBeLessThanOrEqual(45);
      const titles: string[] = feedRes.body.items.map((i: { title: string }) => i.title);
      expect(titles.some((t) => t.includes('Expired') || t.includes('Closed') || t.includes('Undated'))).toBe(
        false
      );

      // Verify global 30-day brand_cache never calls 10-credit POST /v1/brand during discovery
      const uid = (await agent.get('/api/me')).body.account.uid;
      const cachedBrand = await ctx.brandService.resolveBrand(uid, 'builders.mozilla.org');
      expect(cachedBrand.logoSource).toBe('monogram');
      expect(demoClient.counters.brandCalls).toBe(0);

      // Save 2 items and verify Saved tab defaults to soonest deadline first
      const itemA = feedRes.body.items[0];
      const itemB = feedRes.body.items[1];
      await agent
        .patch(`/api/opportunities/${itemA.id}`)
        .set('Origin', TEST_ORIGIN)
        .send({ saved: true })
        .expect(200);
      await agent
        .patch(`/api/opportunities/${itemB.id}`)
        .set('Origin', TEST_ORIGIN)
        .send({ saved: true })
        .expect(200);

      const savedFeed = await agent.get('/api/opportunities?tab=saved').expect(200);
      expect(savedFeed.body.items.length).toBe(2);
      if (savedFeed.body.items[0].deadlineIso && savedFeed.body.items[1].deadlineIso) {
        expect(savedFeed.body.items[0].deadlineIso <= savedFeed.body.items[1].deadlineIso).toBe(
          true
        );
      }

      // Refresh feed: scrapes strictly <= 5 unseen URLs + up to 2 change re-checks
      const scrapesBeforeRefresh = demoClient.counters.scrapeCalls;
      const refreshRes = await agent
        .post('/api/feed/refresh')
        .set('Origin', TEST_ORIGIN)
        .send({})
        .expect(200);
      expect(refreshRes.body.addedCount).toBe(2);
      expect(refreshRes.body.updatedCount).toBeGreaterThanOrEqual(1);
      // 2 unseen + 2 change re-checks = 4 scrapes (strictly <= 5 unseen + 2 rechecks)
      expect(demoClient.counters.scrapeCalls - scrapesBeforeRefresh).toBeLessThanOrEqual(7);

      // Check updated item has changeSummary
      const feedAfter = await agent.get('/api/opportunities?tab=for_you').expect(200);
      expect(feedAfter.body.items.length).toBe(8);
      const updatedItem = feedAfter.body.items.find((i: { hasUpdate: boolean }) => i.hasUpdate);
      expect(updatedItem).toBeTruthy();
      expect(updatedItem.changeSummary).toContain('Deadline extended');
    } finally {
      ctx.database.close();
    }
  });

  it('prevents double-click duplicate scans via per-user scan lock (409 SCAN_IN_PROGRESS)', async () => {
    const ctx = createApp({ config: makeTestConfig() });

    try {
      const agent = await signInDemoAgent(ctx.app);

      // Start async setup scan (wait omitted => 202 running)
      const first = await agent
        .post('/api/setup/scan')
        .set('Origin', TEST_ORIGIN)
        .send({
          profileUrl: 'github.com/maya-chen',
          opportunityTypes: ['grant', 'hackathon'],
          builderStage: 'solo_indie',
          region: 'Global / Remote',
        })
        .expect(202);
      expect(first.body.status).toBe('running');

      // Immediate second click while first scan is running MUST return 409
      const second = await agent
        .post('/api/setup/scan')
        .set('Origin', TEST_ORIGIN)
        .send({
          profileUrl: 'github.com/maya-chen',
          opportunityTypes: ['grant'],
          builderStage: 'solo_indie',
          region: 'Global / Remote',
        })
        .expect(409);
      expect(second.body.error.code).toBe('SCAN_IN_PROGRESS');

      // Wait for async scan to complete cleanly before closing DB
      for (let i = 0; i < 50; i++) {
        const st = await agent.get('/api/setup/scan/status').expect(200);
        if (st.body.status === 'completed' || st.body.status === 'failed') break;
        await new Promise((r) => setTimeout(r, 25));
      }
    } finally {
      ctx.database.close();
    }
  });

  it('enforces settings monitors CRUD, SSRF rejection on watchlist URL, and CANNOT_DELETE_DEFAULT', async () => {
    const ctx = createApp({ config: makeTestConfig() });

    try {
      const agent = await signInDemoAgent(ctx.app);
      await agent
        .post('/api/setup/scan')
        .set('Origin', TEST_ORIGIN)
        .send({
          profileUrl: 'github.com/maya-chen',
          opportunityTypes: ['grant', 'hackathon', 'fellowship'],
          builderStage: 'solo_indie',
          region: 'Global / Remote',
          wait: true,
        })
        .expect(200);

      const settings = await agent.get('/api/settings').expect(200);
      expect(settings.body.monitors.length).toBe(2);
      expect(settings.body.monitors[0].schedule).toBe('every_3_days');

      // Default monitor cannot be deleted
      const defaultMon = settings.body.monitors[0];
      const delDefault = await agent
        .delete(`/api/settings/monitors/${defaultMon.id}`)
        .set('Origin', TEST_ORIGIN)
        .expect(400);
      expect(delDefault.body.error.code).toBe('CANNOT_DELETE_DEFAULT');

      // Default monitor CAN be paused
      const pauseRes = await agent
        .patch(`/api/settings/monitors/${defaultMon.id}`)
        .set('Origin', TEST_ORIGIN)
        .send({ active: false })
        .expect(200);
      expect(pauseRes.body.monitor.active).toBe(false);

      // SSRF watchlist URL MUST be rejected
      const badMon = await agent
        .post('/api/settings/monitors')
        .set('Origin', TEST_ORIGIN)
        .send({ url: 'https://127.0.0.1/admin', label: 'Bad' })
        .expect(400);
      expect(badMon.body.error.code).toBe('INVALID_URL');

      // Valid watchlist URL succeeds and can be deleted
      const goodMon = await agent
        .post('/api/settings/monitors')
        .set('Origin', TEST_ORIGIN)
        .send({ url: 'https://grants.example.org/open', label: 'Example Grants' })
        .expect(201);
      expect(goodMon.body.monitor.kind).toBe('custom');

      await agent
        .delete(`/api/settings/monitors/${goodMon.body.monitor.id}`)
        .set('Origin', TEST_ORIGIN)
        .expect(200);
    } finally {
      ctx.database.close();
    }
  });

  it('LiveContextDevClient never sends sharedParams.profile and never calls /v1/org/browser/profiles', async () => {
    const observedCalls: Array<{ url: string; body?: string }> = [];
    const fakeFetch: typeof fetch = async (input, init) => {
      const url = String(input);
      const body = typeof init?.body === 'string' ? init.body : undefined;
      observedCalls.push({ url, body });
      return new Response(
        JSON.stringify({
          data: { markdown: '# Test', json: {}, results: [], creditsRemaining: 900, creditsLimit: 1000 },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    };

    const cfg = makeTestConfig({
      DEMO_MODE: 'false',
      CONTEXT_CLIENT_ID: 'cid',
      CONTEXT_CLIENT_SECRET: 'csec',
      CONTEXT_REDIRECT_URI: `${TEST_ORIGIN}/oauth/callback`,
    });
    const fakeTokenManager = {
      async executeWithToken<T>(_uid: string, fn: (token: string) => Promise<T>): Promise<T> {
        return fn('live_access_token');
      },
    } as unknown as ConstructorParameters<typeof LiveContextDevClient>[1];

    const liveClient = new LiveContextDevClient(cfg, fakeTokenManager, { fetchImpl: fakeFetch });

    await liveClient.scrape('uid_1', { url: 'https://example.org/grant' });
    await liveClient.search('uid_1', { query: 'open grants 2026' });
    await liveClient.answers('uid_1', { query: 'prep brief', mode: 'ultra', urls: ['https://example.org/grant'] });
    await liveClient.getUsage('uid_1');

    expect(observedCalls.length).toBe(4);
    for (const call of observedCalls) {
      expect(call.url).not.toContain('/org/browser/profiles');
      if (call.body) {
        expect(call.body).not.toContain('sharedParams');
      }
    }
  });
});
