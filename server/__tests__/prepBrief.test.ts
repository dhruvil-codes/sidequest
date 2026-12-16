import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../app.js';
import { loadConfig } from '../config.js';
import { DemoContextDevClient } from '../context/demoClient.js';

const TEST_ORIGIN = 'http://localhost:3000';
const TEST_DATA_KEY_HEX = 'c1b2c3d4e5f60718293a4b5c6d7e8f90c1b2c3d4e5f60718293a4b5c6d7e8f90';

function makeTestConfig() {
  return loadConfig(
    {
      PORT: '3000',
      NODE_ENV: 'test',
      APP_ORIGIN: TEST_ORIGIN,
      DATABASE_PATH: ':memory:',
      DEMO_MODE: 'true',
      DATA_KEY: TEST_DATA_KEY_HEX,
    },
    true
  );
}

describe('1-Click Prep Brief Engine (Fast 11 cr + Ultra 100 cr + Batch Prep) & Credit Guards', () => {
  it('defaults to Fast Prep (11 cr), caches on revisit (0 cr), and upgrades in-place to Ultra (100 cr)', async () => {
    const ctx = createApp({ config: makeTestConfig() });
    const demoClient = ctx.contextClient as DemoContextDevClient;
    const agent = request.agent(ctx.app);

    try {
      const start = await agent.get('/auth/context/start').expect(302);
      await agent.get(start.headers.location).expect(302);

      await agent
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

      const feed = await agent.get('/api/opportunities?tab=for_you').expect(200);
      const firstOpp = feed.body.items[0];
      const creditsBefore = feed.body.usage.creditsRemaining; // 850 - 35 = 815
      expect(creditsBefore).toBe(815);

      // 1. Default POST generates Fast Prep Brief (11 credits)
      const answersBefore = demoClient.counters.answersCalls;
      const fastRes = await agent
        .post(`/api/opportunities/${firstOpp.id}/prep`)
        .set('Origin', TEST_ORIGIN)
        .send({})
        .expect(200);

      expect(fastRes.body.cached).toBe(false);
      expect(fastRes.body.prepBrief.mode).toBe('fast');
      expect(fastRes.body.prepBrief.creditsSpent).toBe(11);
      expect(demoClient.counters.answersCalls).toBe(answersBefore + 1);
      expect(fastRes.body.usage.creditsRemaining).toBe(804);
      expect(fastRes.body.prepBrief.sections.fitAnalysis.verdict).toBeTruthy();
      expect(fastRes.body.prepBrief.sections.positioningStrategy.angle).toBeTruthy();
      expect(fastRes.body.prepBrief.sections.applicationOutline.length).toBeGreaterThanOrEqual(2);
      expect(fastRes.body.prepBrief.sections.submissionChecklist.length).toBeGreaterThanOrEqual(3);
      expect(fastRes.body.prepBrief.markdown).toContain('# Deep Prep Brief:');

      // Usage cache reflects updated 804 balance on /api/me
      const meAfter = await agent.get('/api/me').expect(200);
      expect(meAfter.body.usage.creditsRemaining).toBe(804);

      // 2. Revisit detail endpoint & second Fast POST -> cached, 0 upstream calls, 0 credits spent
      const detail = await agent.get(`/api/opportunities/${firstOpp.id}`).expect(200);
      expect(detail.body.prepBrief.mode).toBe('fast');
      expect(detail.body.opportunity.hasPrepBrief).toBe(true);

      const secondFast = await agent
        .post(`/api/opportunities/${firstOpp.id}/prep`)
        .set('Origin', TEST_ORIGIN)
        .send({ mode: 'fast' })
        .expect(200);
      expect(secondFast.body.cached).toBe(true);
      expect(demoClient.counters.answersCalls).toBe(answersBefore + 1);
      expect(secondFast.body.usage.creditsRemaining).toBe(804);

      // 3. Explicit upgrade to Ultra Deep Research (100 cr) updates in place with upgradedFromFast=true
      const ultraRes = await agent
        .post(`/api/opportunities/${firstOpp.id}/prep`)
        .set('Origin', TEST_ORIGIN)
        .send({ mode: 'ultra' })
        .expect(200);
      expect(ultraRes.body.cached).toBe(false);
      expect(ultraRes.body.prepBrief.mode).toBe('ultra');
      expect(ultraRes.body.prepBrief.upgradedFromFast).toBe(true);
      expect(ultraRes.body.usage.creditsRemaining).toBe(704);
      expect(demoClient.counters.answersCalls).toBe(answersBefore + 2);

      // 4. Subsequent request for ultra serves cached brief at 0 credits
      const cachedUltra = await agent
        .post(`/api/opportunities/${firstOpp.id}/prep`)
        .set('Origin', TEST_ORIGIN)
        .send({ mode: 'ultra' })
        .expect(200);
      expect(cachedUltra.body.cached).toBe(true);
      expect(cachedUltra.body.prepBrief.mode).toBe('ultra');
      expect(demoClient.counters.answersCalls).toBe(answersBefore + 2);
    } finally {
      ctx.database.close();
    }
  });

  it('supports sequential POST /api/opportunities/batch-prep (max 3, skips already-prepped, upfront credit check)', async () => {
    const ctx = createApp({ config: makeTestConfig() });
    const agent = request.agent(ctx.app);

    try {
      const start = await agent.get('/auth/context/start').expect(302);
      await agent.get(start.headers.location).expect(302);

      await agent
        .post('/api/setup/scan')
        .set('Origin', TEST_ORIGIN)
        .send({
          profileUrl: 'github.com/maya-chen',
          opportunityTypes: ['grant', 'startup_credits', 'hackathon'],
          builderStage: 'solo_indie',
          region: 'Global / Remote',
          wait: true,
        })
        .expect(200);

      const feed = await agent.get('/api/opportunities?tab=for_you').expect(200);
      const top3Ids = feed.body.items.slice(0, 3).map((i: { id: string }) => i.id);
      const creditsBefore = feed.body.usage.creditsRemaining;

      // Batch prep top 3 in fast mode (3 * 11 = 33 cr)
      const batch1 = await agent
        .post('/api/opportunities/batch-prep')
        .set('Origin', TEST_ORIGIN)
        .send({ opportunityIds: top3Ids, mode: 'fast' })
        .expect(200);

      expect(batch1.body.mode).toBe('fast');
      expect(batch1.body.totalCreditsSpent).toBe(33);
      expect(batch1.body.results.length).toBe(3);
      expect(batch1.body.results.every((r: { status: string }) => r.status === 'generated')).toBe(
        true
      );
      expect(batch1.body.usage.creditsRemaining).toBe(creditsBefore - 33);

      // Re-running batch prep on same 3 skips all 3 at 0 credits
      const batch2 = await agent
        .post('/api/opportunities/batch-prep')
        .set('Origin', TEST_ORIGIN)
        .send({ opportunityIds: top3Ids, mode: 'fast' })
        .expect(200);
      expect(batch2.body.totalCreditsSpent).toBe(0);
      expect(
        batch2.body.results.every((r: { status: string }) => r.status === 'already_prepped')
      ).toBe(true);
    } finally {
      ctx.database.close();
    }
  });

  it('blocks Fast (<11 cr) and Ultra (<100 cr) generation with 402 USAGE_EXCEEDED + upgradeUrl and flags lowCreditWarning < 150', async () => {
    const ctx = createApp({ config: makeTestConfig() });
    const demoClient = ctx.contextClient as DemoContextDevClient;
    const agent = request.agent(ctx.app);

    try {
      const start = await agent.get('/auth/context/start').expect(302);
      await agent.get(start.headers.location).expect(302);

      await agent
        .post('/api/setup/scan')
        .set('Origin', TEST_ORIGIN)
        .send({
          profileUrl: 'github.com/maya-chen',
          opportunityTypes: ['grant'],
          builderStage: 'solo_indie',
          region: 'Global / Remote',
          wait: true,
        })
        .expect(200);

      const feed = await agent.get('/api/opportunities?tab=for_you').expect(200);
      const targetOpp = feed.body.items[0];

      // 120 cr -> lowCreditWarning=true (<150), canRunFastPrep=true, canRunDeepPrep=true
      const warnRes = await agent
        .post('/api/demo/credits')
        .set('Origin', TEST_ORIGIN)
        .send({ creditsRemaining: 120 })
        .expect(200);
      expect(warnRes.body.usage.lowCreditWarning).toBe(true);
      expect(warnRes.body.usage.canRunFastPrep).toBe(true);
      expect(warnRes.body.usage.canRunDeepPrep).toBe(true);

      // 40 cr -> canRunFastPrep=true (>=11), canRunDeepPrep=false (<100)
      const midRes = await agent
        .post('/api/demo/credits')
        .set('Origin', TEST_ORIGIN)
        .send({ creditsRemaining: 40 })
        .expect(200);
      expect(midRes.body.usage.canRunFastPrep).toBe(true);
      expect(midRes.body.usage.canRunDeepPrep).toBe(false);

      const answersBefore = demoClient.counters.answersCalls;
      // Ultra blocked at 40 cr with 402 USAGE_EXCEEDED
      const ultraBlocked = await agent
        .post(`/api/opportunities/${targetOpp.id}/prep`)
        .set('Origin', TEST_ORIGIN)
        .send({ mode: 'ultra' })
        .expect(402);
      expect(ultraBlocked.body.error.code).toBe('USAGE_EXCEEDED');
      expect(ultraBlocked.body.error.lowCredits).toBe(true);
      expect(ultraBlocked.body.error.details.upgradeUrl).toBe(
        'https://context.dev/dashboard/subscription'
      );
      expect(demoClient.counters.answersCalls).toBe(answersBefore);

      // 5 cr -> Fast blocked too with 402 USAGE_EXCEEDED
      await agent
        .post('/api/demo/credits')
        .set('Origin', TEST_ORIGIN)
        .send({ creditsRemaining: 5 })
        .expect(200);

      const fastBlocked = await agent
        .post(`/api/opportunities/${targetOpp.id}/prep`)
        .set('Origin', TEST_ORIGIN)
        .send({ mode: 'fast' })
        .expect(402);
      expect(fastBlocked.body.error.code).toBe('USAGE_EXCEEDED');
      expect(fastBlocked.body.error.details.creditsRequired).toBe(11);
      expect(demoClient.counters.answersCalls).toBe(answersBefore);
    } finally {
      ctx.database.close();
    }
  });
});
