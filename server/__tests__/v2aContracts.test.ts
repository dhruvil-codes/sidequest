import request from 'supertest';
import { describe, expect, it } from 'vitest';
import {
  CONTEXT_BILLING_URL,
  MAX_MONITORS,
} from '../../shared/types.js';
import { createApp } from '../app.js';
import { PENDING_OAUTH_TTL_MS } from '../auth/session.js';
import { DemoOAuthProvider, TokenManager } from '../auth/tokenManager.js';
import { loadConfig } from '../config.js';
import { DemoContextDevClient } from '../context/demoClient.js';
import { LiveContextDevClient } from '../context/liveClient.js';
import { SidequestDatabase } from '../db/database.js';
import { buildLogoLinkUrl } from '../domain/brandService.js';
import {
  analyzeResumeMarkdown,
  MAX_RESUME_BYTES,
  validateResumeBuffer,
} from '../domain/resumeService.js';
import { computeUid, encryptToken } from '../security/crypto.js';

const TEST_ORIGIN = 'http://localhost:3000';
const TEST_DATA_KEY_HEX = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';

function makeTestConfig(overrides: Record<string, string> = {}) {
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

describe('Sidequest v2A Backend Contracts', () => {
  it('enforces 30-minute pending OAuth TTL for new Context.dev user signup + email verification', () => {
    expect(PENDING_OAUTH_TTL_MS).toBe(30 * 60 * 1000);
  });

  it('builds 0-credit Context.dev Logo Link URLs when CONTEXT_LOGO_CLIENT_ID is set and returns null when unset', async () => {
    expect(buildLogoLinkUrl('https://www.builders.mozilla.org/grants', 'pub_logo_123')).toBe(
      'https://logos.context.dev/?publicClientId=pub_logo_123&domain=builders.mozilla.org&type=icon'
    );
    expect(buildLogoLinkUrl('builders.mozilla.org', '')).toBeNull();
    expect(buildLogoLinkUrl('localhost', 'pub_logo_123')).toBeNull();

    const ctx = createApp({
      config: makeTestConfig({ CONTEXT_LOGO_CLIENT_ID: 'pub_logo_abc' }),
    });
    const demoClient = ctx.contextClient as DemoContextDevClient;
    try {
      const agent = await signInDemoAgent(ctx.app);
      const meRes = await agent.get('/api/me').expect(200);
      expect(meRes.body.logoLinkEnabled).toBe(true);
      expect(meRes.body.logoClientIdConfigured).toBe(true);

      const brand = await ctx.brandService.resolveBrand(
        meRes.body.account.uid,
        'cloudflare.com',
        'Cloudflare'
      );
      expect(brand.logoSource).toBe('logo_link');
      expect(brand.logoUrl).toBe(
        'https://logos.context.dev/?publicClientId=pub_logo_abc&domain=cloudflare.com&type=icon'
      );
      // Discovery brand resolution NEVER spends 10 credits on POST /v1/brand
      expect(demoClient.counters.brandCalls).toBe(0);
    } finally {
      ctx.database.close();
    }
  });

  it('sends OpenAPI v1-compliant payloads across all 5 Context.dev endpoints + POST /v1/parse', async () => {
    const db = new SidequestDatabase(':memory:');
    const key = Buffer.from(TEST_DATA_KEY_HEX, 'hex');
    const uid = computeUid('org_live_1', 'usr_live_1');
    const now = Date.now();
    db.db
      .prepare(
        `INSERT INTO accounts (
          uid, organization_id, org_name, user_id, user_email, user_name,
          access_token_enc, refresh_token_enc, token_expires_at,
          created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        uid,
        'org_live_1',
        'Live Org',
        'usr_live_1',
        'builder@example.com',
        'Builder',
        encryptToken('at_v1_test', key, uid),
        encryptToken('rt_v1_test', key, uid),
        now + 3_600_000,
        now,
        now
      );

    const config = loadConfig(
      {
        PORT: '3000',
        NODE_ENV: 'test',
        APP_ORIGIN: TEST_ORIGIN,
        DATABASE_PATH: ':memory:',
        DEMO_MODE: 'false',
        SESSION_SECRET: 'live_session_secret_32_characters_long_min',
        DATA_KEY: TEST_DATA_KEY_HEX,
        CONTEXT_CLIENT_ID: 'cid_live',
        CONTEXT_CLIENT_SECRET: 'csec_live',
        CONTEXT_REDIRECT_URI: 'http://localhost:3000/oauth/callback',
      },
      true
    );

    const observed: Array<{
      url: string;
      method: string;
      contentType: string | null;
      jsonBody?: Record<string, unknown>;
      rawBodyLength?: number;
    }> = [];

    const fakeFetch: typeof fetch = async (input, init) => {
      const url = String(input);
      const method = init?.method ?? 'GET';
      const headers = new Headers(init?.headers);
      const contentType = headers.get('content-type');
      let jsonBody: Record<string, unknown> | undefined;
      let rawBodyLength: number | undefined;
      if (typeof init?.body === 'string') {
        jsonBody = JSON.parse(init.body) as Record<string, unknown>;
      } else if (init?.body instanceof Uint8Array || Buffer.isBuffer(init?.body)) {
        rawBodyLength = init.body.byteLength;
      }
      observed.push({ url, method, contentType, jsonBody, rawBodyLength });

      if (url.endsWith('/v1/brand')) {
        return new Response(
          JSON.stringify({
            data: {
              name: 'Mozilla',
              logo: 'https://cdn.example.com/mozilla.png',
              colors: { primary: '#1D6FE2' },
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (url.endsWith('/v1/web/scrape')) {
        return new Response(
          JSON.stringify({
            data: {
              markdown: '# Mozilla Grant\nOpen now.',
              metadata: { title: 'Mozilla Grant' },
              json: { title: 'Mozilla Grant', isRolling: true },
              changes: { changed: true, summary: 'Deadline updated' },
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (url.endsWith('/v1/web/search')) {
        return new Response(
          JSON.stringify({
            results: [{ url: 'https://builders.mozilla.org/grants', title: 'Mozilla', snippet: 'Open' }],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (url.endsWith('/v1/web/answers')) {
        return new Response(
          JSON.stringify({
            answer: 'Strong fit.',
            structured: {
              fitAnalysis: { verdict: 'Strong', strengths: ['Rust'], gapsToAddress: [] },
              positioningStrategy: { angle: 'Systems', proofPoints: ['KiteSQL'], differentiator: 'Live' },
              applicationOutline: [{ section: '1', guidance: 'G', draftStarter: 'D' }],
              submissionChecklist: [{ item: 'Ship', required: true }],
            },
            sources: ['https://builders.mozilla.org/grants'],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (url.endsWith('/v1/monitors') && method === 'POST') {
        return new Response(
          JSON.stringify({ id: 'mon_live_1', name: 'Portal Watch', active: true }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (url.includes('/v1/parse?extension=pdf')) {
        return new Response(
          JSON.stringify({ markdown: '# Builder Resume\nTypeScript & Rust engineer' }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response(JSON.stringify({}), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    };

    try {
      const tm = new TokenManager(db, key, new DemoOAuthProvider());
      const client = new LiveContextDevClient(config, tm, { fetchImpl: fakeFetch });

      // 1. POST /v1/brand (never /v1/brand/retrieve)
      const brand = await client.brandRetrieve(uid, 'mozilla.org');
      expect(brand?.name).toBe('Mozilla');
      expect(observed[0].url).toBe('https://api.context.dev/v1/brand');
      expect(observed[0].jsonBody).toEqual({ type: 'by_domain', domain: 'mozilla.org' });

      // 2. POST /v1/web/scrape with jsonParams.schema + changesParams.diff + nested data.*
      const scraped = await client.scrape(uid, {
        url: 'https://builders.mozilla.org/grants',
        markdown: true,
        json: true,
        jsonSchema: { type: 'object', properties: { title: { type: 'string' } } },
        changes: true,
        streamId: 'stream_1',
      });
      expect(scraped.markdown).toContain('Mozilla Grant');
      expect(scraped.json.title).toBe('Mozilla Grant');
      expect(scraped.changes?.changed).toBe(true);
      const scrapeCall = observed[1];
      expect(scrapeCall.url).toBe('https://api.context.dev/v1/web/scrape');
      expect(scrapeCall.jsonBody?.jsonParams).toEqual({
        schema: { type: 'object', properties: { title: { type: 'string' } } },
      });
      expect(scrapeCall.jsonBody?.changesParams).toEqual({ diff: true });
      expect(scrapeCall.jsonBody).not.toHaveProperty('sharedParams');

      // 3. POST /v1/web/search clamps numResults <= 10 and omits highlights by default
      await client.search(uid, { query: 'typescript grants 2026', numResults: 25 });
      const searchCall = observed[2];
      expect(searchCall.url).toBe('https://api.context.dev/v1/web/search');
      expect(searchCall.jsonBody?.numResults).toBe(10);
      expect(searchCall.jsonBody).not.toHaveProperty('highlights');

      // 4. POST /v1/web/answers sends task, mode, controls.sources, and example-object json_format
      await client.answers(uid, {
        mode: 'fast',
        task: 'Create a brief',
        sources: ['https://builders.mozilla.org/grants'],
        jsonFormatExample: {
          fitAnalysis: { verdict: 'Example verdict', strengths: ['Example'], gapsToAddress: [] },
        },
      });
      const ansCall = observed[3];
      expect(ansCall.url).toBe('https://api.context.dev/v1/web/answers');
      expect(ansCall.jsonBody?.mode).toBe('fast');
      expect(ansCall.jsonBody?.task).toBe('Create a brief');
      expect(ansCall.jsonBody?.controls).toEqual({
        sources: ['https://builders.mozilla.org/grants'],
      });
      const jf = ansCall.jsonBody?.json_format as Record<string, unknown>;
      expect(jf).toHaveProperty('fitAnalysis');
      expect(jf).not.toHaveProperty('type');
      expect(jf).not.toHaveProperty('properties');
      expect(jf).not.toHaveProperty('required');

      // 5. POST /v1/monitors uses mode: 'web', target, change_detection, and interval schedule
      await client.createMonitor(uid, {
        label: 'Portal Watch',
        target: 'https://builders.mozilla.org/grants',
        kind: 'custom',
        type: 'page',
        schedule: 'weekly',
        instructions: 'Alert on deadline changes.',
      });
      const monCall = observed[4];
      expect(monCall.url).toBe('https://api.context.dev/v1/monitors');
      expect(monCall.jsonBody).toMatchObject({
        name: 'Portal Watch',
        mode: 'web',
        target: {
          type: 'page',
          url: 'https://builders.mozilla.org/grants',
          instructions: 'Alert on deadline changes.',
        },
        change_detection: {
          type: 'semantic',
        },
        schedule: { type: 'interval', frequency: 7, unit: 'days' },
      });

      // 6. POST /v1/parse?extension=pdf sends raw PDF binary body with application/pdf
      const pdfBytes = Buffer.from('%PDF-1.4\n%%EOF\n', 'utf8');
      const parsed = await client.parseFile(uid, {
        buffer: pdfBytes,
        extension: 'pdf',
        filename: 'maya.pdf',
      });
      expect(parsed.markdown).toContain('Builder Resume');
      expect(parsed.creditsUsed).toBe(1);
      const parseCall = observed[5];
      expect(parseCall.url).toBe('https://api.context.dev/v1/parse?extension=pdf');
      expect(parseCall.contentType).toBe('application/pdf');
      expect(parseCall.rawBodyLength).toBe(pdfBytes.byteLength);
    } finally {
      db.close();
    }
  });

  it('validates PDF/DOCX magic bytes, 5 MiB cap, 0-raw-persistence, and renders resume node in workspace graph', async () => {
    // Unit checks on validateResumeBuffer
    expect(() =>
      validateResumeBuffer({
        fileName: 'fake.pdf',
        contentBase64: Buffer.from('NOT A PDF FILE', 'utf8').toString('base64'),
      })
    ).toThrow(/Only valid PDF/i);

    // ZIP magic with .pdf extension rejected
    expect(() =>
      validateResumeBuffer({
        fileName: 'spoof.pdf',
        contentBase64: Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x00, 0x00]).toString('base64'),
      })
    ).toThrow(/DOCX/i);

    // Valid DOCX magic with .docx passes
    const validDocx = validateResumeBuffer({
      fileName: '../../evil/my resume.docx',
      contentBase64: Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00]).toString('base64'),
    });
    expect(validDocx.extension).toBe('docx');
    expect(validDocx.fileName).toBe('my resume.docx');

    // Deterministic audit check
    const det = analyzeResumeMarkdown({
      markdown:
        '# Maya Chen\nB.S. Computer Science, UC Berkeley\nhttps://github.com/maya-chen https://kitesql.dev\n- Built KiteSQL in TypeScript and Rust with 14,200 weekly active users and 62% lower latency.\n- Shipped TraceAgent eval suite with 1,850 stars.\nSkills: TypeScript, Rust, Node.js, Python, SQLite',
      fileName: 'maya-resume.pdf',
      extension: 'pdf',
      profile: null,
      parseCreditsUsed: 1,
    });
    expect(det.readinessScore).toBeGreaterThanOrEqual(80);
    expect(det.readinessChecks.length).toBe(6);
    expect(det.proofPoints.length).toBeGreaterThanOrEqual(2);

    // End-to-end HTTP test via POST /api/workspace/resume
    const ctx = createApp({ config: makeTestConfig() });
    const demoClient = ctx.contextClient as DemoContextDevClient;
    try {
      const agent = await signInDemoAgent(ctx.app);

      // First run a quick scan so graph has github + opportunities
      await agent
        .post('/api/workspace/scan')
        .set('Origin', TEST_ORIGIN)
        .send({ urls: ['github.com/maya-chen'], wait: true })
        .expect(200);

      // 1. Invalid magic bytes -> 400 BEFORE spending credits (0 parseFile calls)
      const parseBeforeBad = demoClient.counters.parseFileCalls;
      await agent
        .post('/api/workspace/resume')
        .set('Origin', TEST_ORIGIN)
        .send({
          fileName: 'bad.pdf',
          contentBase64: Buffer.from('plain text masquerading as pdf').toString('base64'),
        })
        .expect(400);
      expect(demoClient.counters.parseFileCalls).toBe(parseBeforeBad);

      // 2. Oversized > 5 MiB decoded payload -> 413 PAYLOAD_TOO_LARGE
      const oversizedBuf = Buffer.alloc(MAX_RESUME_BYTES + 1024, 0x41);
      oversizedBuf.write('%PDF-1.4\n', 0, 'utf8');
      const oversizedRes = await agent
        .post('/api/workspace/resume')
        .set('Origin', TEST_ORIGIN)
        .send({
          fileName: 'huge.pdf',
          contentBase64: oversizedBuf.toString('base64'),
        })
        .expect(413);
      expect(oversizedRes.body.error.code).toBe('PAYLOAD_TOO_LARGE');

      // 3. Valid synthetic PDF (including multi-MB under 5 MiB verifying 8mb route parser!)
      const validPdf = Buffer.concat([
        Buffer.from('%PDF-1.4\n% synthetic test resume\n%%EOF\n', 'utf8'),
        Buffer.alloc(400_000, 0x20), // > 256kb global limit, proves route-scoped 8mb parser works!
      ]);
      const uploadRes = await agent
        .post('/api/workspace/resume')
        .set('Origin', TEST_ORIGIN)
        .send({
          fileName: 'maya-chen-cv.pdf',
          contentBase64: validPdf.toString('base64'),
        })
        .expect(200);

      expect(uploadRes.body.resumeAudit.fileName).toBe('maya-chen-cv.pdf');
      expect(uploadRes.body.resumeAudit.extension).toBe('pdf');
      expect(uploadRes.body.resumeAudit.readinessScore).toBeGreaterThanOrEqual(80);
      expect(uploadRes.body.resumeAudit.proofPoints.length).toBeGreaterThanOrEqual(3);
      expect(uploadRes.body.readinessAudit.hasResume).toBe(true);
      expect(uploadRes.body.workspace.resumeAudit.fileName).toBe('maya-chen-cv.pdf');

      // Resume source node must appear in Column 1 of the SVG graph with connected edges
      const resumeNode = uploadRes.body.workspace.graph.sources.find(
        (s: { sourceKind?: string }) => s.sourceKind === 'resume'
      );
      expect(resumeNode).toBeTruthy();
      expect(
        uploadRes.body.workspace.graph.edges.some(
          (e: { from: string }) => e.from === resumeNode.id
        )
      ).toBe(true);

      // Zero raw bytes or raw markdown columns persisted in resume_audits table
      const cols = (
        ctx.database.db.prepare('PRAGMA table_info(resume_audits)').all() as Array<{ name: string }>
      ).map((c) => c.name);
      expect(cols).not.toContain('raw_bytes');
      expect(cols).not.toContain('raw_markdown');
      expect(cols).not.toContain('content_base64');

      // 4. Credits === 0 blocks resume upload with 402 USAGE_EXCEEDED + upgradeUrl
      await agent
        .post('/api/demo/credits')
        .set('Origin', TEST_ORIGIN)
        .send({ creditsRemaining: 0 })
        .expect(200);

      const noCreditRes = await agent
        .post('/api/workspace/resume')
        .set('Origin', TEST_ORIGIN)
        .send({
          fileName: 'maya.pdf',
          contentBase64: Buffer.from('%PDF-1.4\n%%EOF\n', 'utf8').toString('base64'),
        })
        .expect(402);
      expect(noCreditRes.body.error.code).toBe('USAGE_EXCEEDED');
      expect(noCreditRes.body.error.details.upgradeUrl).toBe(CONTEXT_BILLING_URL);
    } finally {
      ctx.database.close();
    }
  });

  it('supports 1-click POST /api/opportunities/:id/watch and enforces MAX_MONITORS = 8 with 409 MONITOR_LIMIT_REACHED', async () => {
    const ctx = createApp({ config: makeTestConfig() });
    try {
      const agent = await signInDemoAgent(ctx.app);
      await agent
        .post('/api/workspace/scan')
        .set('Origin', TEST_ORIGIN)
        .send({ urls: ['github.com/maya-chen'], wait: true })
        .expect(200);

      const state = await agent.get('/api/workspace/state').expect(200);
      expect(state.body.monitors.length).toBe(2); // 2 default search monitors @ every_3_days
      expect(state.body.monitors[0].schedule).toBe('every_3_days');
      const opp = state.body.opportunities[0];

      // 1-click Watch creates weekly page monitor
      const watch1 = await agent
        .post(`/api/opportunities/${opp.id}/watch`)
        .set('Origin', TEST_ORIGIN)
        .send({})
        .expect(201);
      expect(watch1.body.alreadyWatching).toBe(false);
      expect(watch1.body.monitor.schedule).toBe('weekly');
      expect(watch1.body.monitor.monitorType).toBe('page');

      // Second watch on same opportunity deduplicates (no duplicate slot burned)
      const watch2 = await agent
        .post(`/api/opportunities/${opp.id}/watch`)
        .set('Origin', TEST_ORIGIN)
        .send({})
        .expect(200);
      expect(watch2.body.alreadyWatching).toBe(true);

      // Fill remaining slots up to MAX_MONITORS (8)
      const remainingSlots = MAX_MONITORS - watch2.body.monitors.length;
      for (let i = 0; i < remainingSlots; i += 1) {
        await agent
          .post('/api/settings/monitors')
          .set('Origin', TEST_ORIGIN)
          .send({ url: `https://grants-${i}.example.org/open`, label: `Grant ${i}` })
          .expect(201);
      }

      // 9th monitor MUST fail with 409 MONITOR_LIMIT_REACHED + CONTEXT_BILLING_URL
      const overLimit = await agent
        .post('/api/settings/monitors')
        .set('Origin', TEST_ORIGIN)
        .send({ url: 'https://grants-overflow.example.org/open', label: 'Overflow' })
        .expect(409);
      expect(overLimit.body.error.code).toBe('MONITOR_LIMIT_REACHED');
      expect(overLimit.body.error.details.limit).toBe(8);
      expect(overLimit.body.error.details.upgradeUrl).toBe(CONTEXT_BILLING_URL);

      // Watch on another un-watched opportunity also returns 409 MONITOR_LIMIT_REACHED
      const secondOpp = state.body.opportunities[1];
      const watchOverLimit = await agent
        .post(`/api/opportunities/${secondOpp.id}/watch`)
        .set('Origin', TEST_ORIGIN)
        .send({})
        .expect(409);
      expect(watchOverLimit.body.error.code).toBe('MONITOR_LIMIT_REACHED');
      expect(watchOverLimit.body.error.details.upgradeUrl).toBe(CONTEXT_BILLING_URL);
    } finally {
      ctx.database.close();
    }
  });

  it('protects GET /api/admin/metrics (404 when unset, 401 on wrong token, 200 zero-PII on valid Bearer) and validates POST /api/telemetry/event', async () => {
    // 1. When ADMIN_SECRET is unset -> 404 NOT_FOUND
    const ctxNoSecret = createApp({ config: makeTestConfig({ ADMIN_SECRET: '' }) });
    try {
      await request(ctxNoSecret.app).get('/api/admin/metrics').expect(404);
      await request(ctxNoSecret.app)
        .get('/api/admin/metrics')
        .set('Authorization', 'Bearer anything')
        .expect(404);
    } finally {
      ctxNoSecret.database.close();
    }

    // 2. When ADMIN_SECRET is configured -> 401 on missing/wrong token, 200 zero-PII on valid token
    const secret = 'super_secret_founder_metrics_token_2026';
    const ctx = createApp({ config: makeTestConfig({ ADMIN_SECRET: secret }) });
    try {
      await request(ctx.app).get('/api/admin/metrics').expect(401);
      await request(ctx.app)
        .get('/api/admin/metrics')
        .set('Authorization', 'Bearer wrong_secret')
        .expect(401);

      const agent = await signInDemoAgent(ctx.app);
      await agent
        .post('/api/workspace/scan')
        .set('Origin', TEST_ORIGIN)
        .send({ urls: ['github.com/maya-chen'], wait: true })
        .expect(200);

      // Upload resume + run fast prep + batch prep + telemetry beacons
      await agent
        .post('/api/workspace/resume')
        .set('Origin', TEST_ORIGIN)
        .send({
          fileName: 'maya.pdf',
          contentBase64: Buffer.from('%PDF-1.4\n%%EOF\n', 'utf8').toString('base64'),
        })
        .expect(200);

      await agent
        .post('/api/opportunities/batch-prep')
        .set('Origin', TEST_ORIGIN)
        .send({ mode: 'fast' })
        .expect(200);

      // Valid allowlisted client telemetry events
      await agent
        .post('/api/telemetry/event')
        .set('Origin', TEST_ORIGIN)
        .send({ eventType: 'share_card_exported' })
        .expect(200);
      await agent
        .post('/api/workspace/telemetry')
        .set('Origin', TEST_ORIGIN)
        .send({ eventType: 'upgrade_cta_shown' })
        .expect(200);
      await agent
        .post('/api/telemetry/event')
        .set('Origin', TEST_ORIGIN)
        .send({ eventType: 'upgrade_cta_clicked' })
        .expect(200);

      // Disallowed telemetry event name rejected with 400
      await agent
        .post('/api/telemetry/event')
        .set('Origin', TEST_ORIGIN)
        .send({ eventType: 'arbitrary_pii_event' })
        .expect(400);

      // Fetch founder metrics with valid Bearer token
      const metricsRes = await request(ctx.app)
        .get('/api/admin/metrics')
        .set('Authorization', `Bearer ${secret}`)
        .expect(200);

      expect(metricsRes.headers['cache-control']).toContain('no-store');
      expect(metricsRes.body.accounts.total).toBe(1);
      expect(metricsRes.body.accounts.onboarded).toBe(1);
      expect(metricsRes.body.accounts.active7d).toBe(1);
      expect(metricsRes.body.usage.totalScans).toBeGreaterThanOrEqual(1);
      expect(metricsRes.body.usage.resumesParsed).toBe(1);
      expect(metricsRes.body.usage.fastPreps).toBe(3);
      expect(metricsRes.body.usage.batchPrepsRun).toBe(1);
      expect(metricsRes.body.usage.activeMonitorsTotal).toBe(2);
      expect(metricsRes.body.usage.totalCreditsConsumed).toBeGreaterThan(0);
      expect(metricsRes.body.conversionSignals).toEqual({
        shareCardsExported: 1,
        upgradeCtaShown: 1,
        upgradeCtaClicked: 1,
      });

      // Zero PII anywhere in the serialized metrics JSON
      const rawJson = JSON.stringify(metricsRes.body).toLowerCase();
      expect(rawJson).not.toContain('maya@sidequest.dev');
      expect(rawJson).not.toContain('email');
      expect(rawJson).not.toContain('username');
      expect(rawJson).not.toContain('uid');
    } finally {
      ctx.database.close();
    }
  });
});
