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

describe('1-Click Deep Prep Brief Engine & Credit Guards', () => {
  it('generates and persists a 4-section brief (deducts 100 credits, invalidates usage cache, 0 credits on revisit)', async () => {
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
      const creditsBefore = feed.body.usage.creditsRemaining; // 850 - 25 = 825
      expect(creditsBefore).toBe(825);

      // 1. Generate Deep Prep Brief
      const answersBefore = demoClient.counters.answersCalls;
      const prepRes = await agent
        .post(`/api/opportunities/${firstOpp.id}/prep`)
        .set('Origin', TEST_ORIGIN)
        .send({})
        .expect(200);

      expect(prepRes.body.cached).toBe(false);
      expect(demoClient.counters.answersCalls).toBe(answersBefore + 1);
      expect(prepRes.body.usage.creditsRemaining).toBe(725);
      expect(prepRes.body.prepBrief.sections.fitAnalysis.verdict).toBeTruthy();
      expect(prepRes.body.prepBrief.sections.positioningStrategy.angle).toBeTruthy();
      expect(prepRes.body.prepBrief.sections.applicationOutline.length).toBeGreaterThanOrEqual(2);
      expect(prepRes.body.prepBrief.sections.submissionChecklist.length).toBeGreaterThanOrEqual(3);
      expect(prepRes.body.prepBrief.markdown).toContain('# Deep Prep Brief:');

      // Usage cache must already reflect updated 725 balance on /api/me
      const meAfter = await agent.get('/api/me').expect(200);
      expect(meAfter.body.usage.creditsRemaining).toBe(725);

      // 2. Revisit detail endpoint -> brief persisted
      const detail = await agent.get(`/api/opportunities/${firstOpp.id}`).expect(200);
      expect(detail.body.prepBrief).not.toBeNull();
      expect(detail.body.opportunity.hasPrepBrief).toBe(true);

      // 3. Second POST without regenerate=true -> cached, 0 upstream calls, 0 credits spent!
      const secondPrep = await agent
        .post(`/api/opportunities/${firstOpp.id}/prep`)
        .set('Origin', TEST_ORIGIN)
        .send({})
        .expect(200);

      expect(secondPrep.body.cached).toBe(true);
      expect(demoClient.counters.answersCalls).toBe(answersBefore + 1);
      expect(secondPrep.body.usage.creditsRemaining).toBe(725);
    } finally {
      ctx.database.close();
    }
  });

  it('blocks generation with 402 LOW_CREDITS when remaining credits < 100 and flags lowCreditWarning < 150', async () => {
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

      // Set demo credits to 120 -> lowCreditWarning=true (<150), canRunDeepPrep=true (>=100)
      const warnRes = await agent
        .post('/api/demo/credits')
        .set('Origin', TEST_ORIGIN)
        .send({ creditsRemaining: 120 })
        .expect(200);
      expect(warnRes.body.usage.lowCreditWarning).toBe(true);
      expect(warnRes.body.usage.canRunDeepPrep).toBe(true);

      // Set demo credits to 40 -> lowCreditWarning=true, canRunDeepPrep=false
      const lowRes = await agent
        .post('/api/demo/credits')
        .set('Origin', TEST_ORIGIN)
        .send({ creditsRemaining: 40 })
        .expect(200);
      expect(lowRes.body.usage.lowCreditWarning).toBe(true);
      expect(lowRes.body.usage.canRunDeepPrep).toBe(false);

      const answersBefore = demoClient.counters.answersCalls;
      const blocked = await agent
        .post(`/api/opportunities/${targetOpp.id}/prep`)
        .set('Origin', TEST_ORIGIN)
        .send({})
        .expect(402);

      expect(blocked.body.error.code).toBe('LOW_CREDITS');
      expect(blocked.body.error.lowCredits).toBe(true);
      expect(demoClient.counters.answersCalls).toBe(answersBefore); // 0 upstream calls
    } finally {
      ctx.database.close();
    }
  });
});
