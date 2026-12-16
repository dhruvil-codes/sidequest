import crypto from 'node:crypto';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../app.js';
import {
  DemoOAuthProvider,
  InvalidGrantError,
  type OAuthProvider,
  type OAuthTokenResponse,
  TokenManager,
} from '../auth/tokenManager.js';
import { loadConfig } from '../config.js';
import { SidequestDatabase } from '../db/database.js';
import {
  computeCodeChallengeS256,
  computeUid,
  decryptToken,
  encryptToken,
  generateCodeVerifier,
} from '../security/crypto.js';
import { NeedsReconnectError } from '../security/middleware.js';

const TEST_ORIGIN = 'http://localhost:3000';
const TEST_DATA_KEY_HEX = 'a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5c6d7e8f90';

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

describe('Auth, PKCE, AES-256-GCM Vault, Mutex & Security Middleware', () => {
  it('generates RFC 7636 PKCE verifier (43-128 chars) and valid S256 challenge', () => {
    const verifier = generateCodeVerifier();
    expect(verifier.length).toBeGreaterThanOrEqual(43);
    expect(verifier.length).toBeLessThanOrEqual(128);
    expect(verifier).toMatch(/^[A-Za-z0-9_-]+$/);

    const expected = crypto.createHash('sha256').update(verifier, 'ascii').digest('base64url');
    expect(computeCodeChallengeS256(verifier)).toBe(expected);
  });

  it('encrypts and decrypts tokens with AES-256-GCM and rejects wrong uid AAD or tampering', () => {
    const key = Buffer.from(TEST_DATA_KEY_HEX, 'hex');
    const uidA = computeUid('org_1', 'user_1');
    const uidB = computeUid('org_1', 'user_2');

    const enc1 = encryptToken('secret_refresh_token_123', key, uidA);
    const enc2 = encryptToken('secret_refresh_token_123', key, uidA);
    expect(enc1).not.toBe(enc2); // fresh random 12-byte IV every time
    expect(enc1.startsWith('v1:')).toBe(true);
    expect(decryptToken(enc1, key, uidA)).toBe('secret_refresh_token_123');

    // Wrong AAD must fail
    expect(() => decryptToken(enc1, key, uidB)).toThrow();

    // Tampered ciphertext must fail
    const parts = enc1.split(':');
    parts[3] = parts[3].slice(0, -2) + 'AA';
    expect(() => decryptToken(parts.join(':'), key, uidA)).toThrow();
  });

  it('fails fast in live mode when required secrets are missing and hides demo route', async () => {
    expect(() =>
      loadConfig(
        {
          DEMO_MODE: 'false',
          DATABASE_PATH: ':memory:',
        },
        true
      )
    ).toThrow(/DATA_KEY/);

    expect(() =>
      loadConfig(
        {
          DEMO_MODE: 'false',
          DATA_KEY: TEST_DATA_KEY_HEX,
          DATABASE_PATH: ':memory:',
        },
        true
      )
    ).toThrow(/CONTEXT_CLIENT_ID/);

    const liveConfig = makeTestConfig({
      DEMO_MODE: 'false',
      CONTEXT_CLIENT_ID: 'cid_live',
      CONTEXT_CLIENT_SECRET: 'csec_live',
      CONTEXT_REDIRECT_URI: `${TEST_ORIGIN}/oauth/callback`,
    });
    const ctx = createApp({ config: liveConfig });
    try {
      await request(ctx.app)
        .post('/api/demo/credits')
        .set('Origin', TEST_ORIGIN)
        .send({ creditsRemaining: 50 })
        .expect(404);
    } finally {
      ctx.database.close();
    }
  });

  it('builds exact Context.dev authorize URL with PKCE S256 & scopes in live mode', async () => {
    const liveConfig = makeTestConfig({
      DEMO_MODE: 'false',
      CONTEXT_CLIENT_ID: 'cid_live',
      CONTEXT_CLIENT_SECRET: 'csec_live',
      CONTEXT_REDIRECT_URI: `${TEST_ORIGIN}/oauth/callback`,
    });
    const ctx = createApp({ config: liveConfig });

    try {
      const res = await request(ctx.app).get('/auth/context/start').expect(302);
      const loc = new URL(res.headers.location);
      expect(loc.origin + loc.pathname).toBe('https://www.context.dev/oauth2/authorize');
      expect(loc.searchParams.get('response_type')).toBe('code');
      expect(loc.searchParams.get('client_id')).toBe('cid_live');
      expect(loc.searchParams.get('scope')).toBe('profile data:execute monitors:write logs:read');
      expect(loc.searchParams.get('code_challenge_method')).toBe('S256');
      expect(loc.searchParams.get('code_challenge')).toBeTruthy();
      expect(loc.searchParams.get('state')).toBeTruthy();

      const setCookie = res.headers['set-cookie']?.[0] || '';
      expect(setCookie).toContain('sq_sid=');
      expect(setCookie).toContain('HttpOnly');
      expect(setCookie).toContain('SameSite=Lax');
    } finally {
      ctx.database.close();
    }
  });

  it('handles access_denied consent decline cleanly -> /?declined=1', async () => {
    const ctx = createApp({ config: makeTestConfig() });
    const agent = request.agent(ctx.app);

    try {
      const startRes = await agent.get('/auth/context/start?simulate=decline').expect(302);
      const cbRes = await agent.get(startRes.headers.location).expect(302);
      expect(cbRes.headers.location).toBe('/?declined=1');

      const me = await agent.get('/api/me').expect(200);
      expect(me.body.authenticated).toBe(false);
    } finally {
      ctx.database.close();
    }
  });

  it('rejects invalid state WITHOUT clearing an existing authenticated session', async () => {
    const ctx = createApp({ config: makeTestConfig() });
    const agent = request.agent(ctx.app);

    try {
      // Complete legitimate login first
      const startRes = await agent.get('/auth/context/start').expect(302);
      const cbRes = await agent.get(startRes.headers.location).expect(302);
      expect(cbRes.headers.location).toBe('/workspace');

      // Start a second OAuth attempt (e.g. reconnect) so pending state exists on this session
      await agent.get('/auth/context/start').expect(302);

      // Hit callback with tampered state
      const badCb = await agent
        .get('/oauth/callback?code=fake&state=wrong_state_value')
        .expect(302);
      expect(badCb.headers.location).toBe('/?auth_error=invalid_state');

      // Existing authenticated session MUST remain intact!
      const me = await agent.get('/api/me').expect(200);
      expect(me.body.authenticated).toBe(true);
      expect(me.body.account.userEmail).toBe('maya@sidequest.dev');
    } finally {
      ctx.database.close();
    }
  });

  it('rotates session cookie on login, enforces CSRF origin & security headers, and revokes on disconnect', async () => {
    const ctx = createApp({ config: makeTestConfig() });
    const agent = request.agent(ctx.app);

    try {
      const startRes = await agent.get('/auth/context/start').expect(302);
      const preSidCookie = startRes.headers['set-cookie']?.[0] || '';
      const cbRes = await agent.get(startRes.headers.location).expect(302);
      const postSidCookie = cbRes.headers['set-cookie']?.[0] || '';
      expect(postSidCookie).not.toBe(preSidCookie);

      // Verify security headers on /api/me
      const me = await agent.get('/api/me').expect(200);
      expect(me.headers['content-security-policy']).toContain("default-src 'self'");
      expect(me.headers['content-security-policy']).toContain('blob:');
      expect(me.headers['referrer-policy']).toBe('strict-origin-when-cross-origin');
      expect(me.headers['cache-control']).toContain('no-store');
      expect(me.headers['x-content-type-options']).toBe('nosniff');
      expect(me.headers['x-frame-options']).toBe('DENY');

      // Cross-origin POST must be blocked with 403 CSRF_ORIGIN_MISMATCH
      const csrfRes = await agent
        .post('/auth/disconnect')
        .set('Origin', 'https://evil.example.com')
        .send({})
        .expect(403);
      expect(csrfRes.body.error.code).toBe('CSRF_ORIGIN_MISMATCH');

      // Legitimate disconnect calls /oauth2/revoke and clears session
      await agent.post('/auth/disconnect').set('Origin', TEST_ORIGIN).send({}).expect(200);
      const demoProvider = ctx.oauthProvider as DemoOAuthProvider;
      expect(demoProvider.revokedTokens.length).toBe(2); // refresh + access revoked

      const afterMe = await agent.get('/api/me').expect(200);
      expect(afterMe.body.authenticated).toBe(false);
    } finally {
      ctx.database.close();
    }
  });

  it('serializes 5 concurrent token refreshes via per-user mutex (exactly 1 refresh, no token reuse)', async () => {
    const db = new SidequestDatabase(':memory:');
    const key = Buffer.from(TEST_DATA_KEY_HEX, 'hex');
    const uid = computeUid('org_pin_1', 'usr_1');

    let refreshCallCount = 0;
    const seenRefreshTokens: string[] = [];

    const mockProvider: OAuthProvider = {
      async exchangeAuthorizationCode() {
        throw new Error('not used');
      },
      async refreshAccessToken({ refreshToken }) {
        refreshCallCount += 1;
        seenRefreshTokens.push(refreshToken);
        // Simulate single-use rotating refresh token server
        if (refreshToken !== 'rt_initial') {
          throw new InvalidGrantError('Reused rotated refresh token!');
        }
        await new Promise((r) => setTimeout(r, 30));
        return {
          access_token: 'at_rotated_2',
          refresh_token: 'rt_rotated_2',
          expires_in: 3600,
          organization_id: 'org_pin_1',
          user: { id: 'usr_1' },
        };
      },
      async revokeToken() {},
    };

    const now = Date.now();
    db.db
      .prepare(
        `INSERT INTO accounts (
           uid, organization_id, user_id, access_token_enc, refresh_token_enc,
           token_expires_at, needs_reconnect, created_at, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?)`
      )
      .run(
        uid,
        'org_pin_1',
        'usr_1',
        encryptToken('at_expired_1', key, uid),
        encryptToken('rt_initial', key, uid),
        now - 10_000, // already expired
        now,
        now
      );

    const tokenManager = new TokenManager(db, key, mockProvider);

    try {
      const results = await Promise.all([
        tokenManager.executeWithToken(uid, async (t) => `c1:${t}`),
        tokenManager.executeWithToken(uid, async (t) => `c2:${t}`),
        tokenManager.executeWithToken(uid, async (t) => `c3:${t}`),
        tokenManager.executeWithToken(uid, async (t) => `c4:${t}`),
        tokenManager.executeWithToken(uid, async (t) => `c5:${t}`),
      ]);

      expect(refreshCallCount).toBe(1);
      expect(seenRefreshTokens).toEqual(['rt_initial']);
      expect(results).toEqual([
        'c1:at_rotated_2',
        'c2:at_rotated_2',
        'c3:at_rotated_2',
        'c4:at_rotated_2',
        'c5:at_rotated_2',
      ]);

      // Verify rotated refresh token was immediately persisted in SQLite
      const stored = db.getAccount(uid)!;
      expect(decryptToken(stored.refresh_token_enc!, key, uid)).toBe('rt_rotated_2');
      expect(decryptToken(stored.access_token_enc!, key, uid)).toBe('at_rotated_2');
    } finally {
      db.close();
    }
  });

  it('marks account needs_reconnect on organization_id mismatch or invalid_grant while preserving saved data', async () => {
    const db = new SidequestDatabase(':memory:');
    const key = Buffer.from(TEST_DATA_KEY_HEX, 'hex');
    const uid = computeUid('org_expected', 'usr_1');
    const now = Date.now();

    const seedExpiredAccount = () => {
      db.db.prepare('DELETE FROM accounts WHERE uid = ?').run(uid);
      db.db
        .prepare(
          `INSERT INTO accounts (
             uid, organization_id, user_id, access_token_enc, refresh_token_enc,
             token_expires_at, needs_reconnect, created_at, updated_at
           ) VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?)`
        )
        .run(
          uid,
          'org_expected',
          'usr_1',
          encryptToken('at_old', key, uid),
          encryptToken('rt_old', key, uid),
          now - 5000,
          now,
          now
        );
    };

    try {
      // Case 1: Organization pinning mismatch
      seedExpiredAccount();
      const mismatchProvider: OAuthProvider = {
        async exchangeAuthorizationCode() {
          throw new Error('unused');
        },
        async refreshAccessToken(): Promise<OAuthTokenResponse> {
          return {
            access_token: 'at_other',
            refresh_token: 'rt_other',
            expires_in: 3600,
            organization_id: 'org_WRONG',
            user: { id: 'usr_1' },
          };
        },
        async revokeToken() {},
      };
      const tm1 = new TokenManager(db, key, mismatchProvider);
      await expect(tm1.getValidAccessToken(uid)).rejects.toBeInstanceOf(NeedsReconnectError);
      expect(db.getAccount(uid)?.needs_reconnect).toBe(1);
      expect(db.getAccount(uid)?.access_token_enc).toBeNull();

      // Case 2: invalid_grant preserves opportunities and returns 401 needsReconnect via HTTP route
      seedExpiredAccount();
      db.db
        .prepare(
          `INSERT INTO opportunities (
             id, uid, canonical_url, official_url, domain, title, organization, category,
             value_display, value_usd, deadline_iso, is_rolling, match_score, why_it_fits,
             summary_bullets_json, eligibility_pills_json, eligibility_checks_json,
             saved, verified_at, created_at, updated_at
           ) VALUES ('opp_keep', ?, 'https://example.org/g', 'https://example.org/g', 'example.org',
             'Saved Grant', 'Org', 'grant', '$10k', 10000, '2027-01-01', 0, 90, 'Fit',
             '[]', '[]', '[]', 1, ?, ?, ?)`
        )
        .run(uid, now, now, now);

      const invalidGrantProvider: OAuthProvider = {
        async exchangeAuthorizationCode() {
          throw new Error('unused');
        },
        async refreshAccessToken() {
          throw new InvalidGrantError('token revoked');
        },
        async revokeToken() {},
      };

      const cfg = makeTestConfig();
      const ctx = createApp({
        config: cfg,
        database: db,
        oauthProvider: invalidGrantProvider,
      });

      // Attach a valid session directly for HTTP verification
      db.db
        .prepare(
          `INSERT INTO sessions (sid, uid, expires_at, created_at) VALUES ('sid_test_invalid_grant_1234', ?, ?, ?)`
        )
        .run(uid, now + 600_000, now);

      const res = await request(ctx.app)
        .post('/api/feed/refresh')
        .set('Origin', TEST_ORIGIN)
        .set('Cookie', 'sq_sid=sid_test_invalid_grant_1234')
        .send({})
        .expect(401);

      expect(res.body.error.code).toBe('NEEDS_RECONNECT');
      expect(res.body.error.needsReconnect).toBe(true);
      expect(db.getAccount(uid)?.needs_reconnect).toBe(1);

      // Saved opportunity MUST be preserved!
      const kept = db.db
        .prepare('SELECT id, saved FROM opportunities WHERE id = ?')
        .get('opp_keep') as { id: string; saved: number } | undefined;
      expect(kept?.saved).toBe(1);
    } finally {
      db.close();
    }
  });

  it('validates SSRF rules on POST /auth/context/prepare and atomically hands off pending URLs across OAuth session rotation', async () => {
    const ctx = createApp({ config: makeTestConfig() });
    const agent = request.agent(ctx.app);

    try {
      // Reject private/loopback/insecure/file/metadata URLs
      const badUrls = [
        'http://github.com/maya-chen',
        'https://localhost/admin',
        'https://127.0.0.1:8080/secret',
        'https://169.254.169.254/latest/meta-data',
        'file:///etc/passwd',
        'not a valid url',
      ];
      for (const bad of badUrls) {
        const res = await agent
          .post('/auth/context/prepare')
          .set('Origin', TEST_ORIGIN)
          .send({ urls: [bad] })
          .expect(400);
        expect(res.body.error.code).toBe('INVALID_URL');
      }

      // Reject > 5 URLs
      const tooMany = await agent
        .post('/auth/context/prepare')
        .set('Origin', TEST_ORIGIN)
        .send({
          urls: [
            'github.com/a',
            'github.com/b',
            'github.com/c',
            'github.com/d',
            'github.com/e',
            'github.com/f',
          ],
        })
        .expect(400);
      expect(tooMany.body.error.code).toBe('VALIDATION_ERROR');

      // Accept valid multi-URL submission (deduping duplicates)
      const prepRes = await agent
        .post('/auth/context/prepare')
        .set('Origin', TEST_ORIGIN)
        .send({
          urls: [
            'github.com/maya-chen',
            'https://x.com/mayabuilds',
            'https://github.com/maya-chen/?utm_source=hero',
          ],
        })
        .expect(200);

      expect(prepRes.body.ok).toBe(true);
      expect(prepRes.body.alreadyAuthenticated).toBe(false);
      expect(prepRes.body.redirectTo).toBe('/auth/context/start');
      expect(prepRes.body.urls).toEqual([
        'https://github.com/maya-chen',
        'https://x.com/mayabuilds',
      ]);

      const preAuthCookie = prepRes.headers['set-cookie']?.[0] || '';
      expect(preAuthCookie).toContain('sq_sid=');

      // OAuth start -> callback rotates session AND transfers pending_urls_json -> accounts.pending_scan_urls_json
      const startRes = await agent.get('/auth/context/start').expect(302);
      const cbRes = await agent.get(startRes.headers.location).expect(302);
      expect(cbRes.headers.location).toBe('/workspace?autostart=1');

      const postAuthCookie = cbRes.headers['set-cookie']?.[0] || '';
      expect(postAuthCookie).not.toBe(preAuthCookie);

      const me = await agent.get('/api/me').expect(200);
      const uid = me.body.account.uid as string;
      expect(ctx.database.getAccountPendingScanUrls(uid)).toEqual([
        'https://github.com/maya-chen',
        'https://x.com/mayabuilds',
      ]);

      // Already-authenticated prepare skips OAuth and updates pending_scan_urls_json directly
      const prepAuthed = await agent
        .post('/auth/context/prepare')
        .set('Origin', TEST_ORIGIN)
        .send({ urls: ['https://linkedin.com/in/maya-chen'] })
        .expect(200);

      expect(prepAuthed.body.alreadyAuthenticated).toBe(true);
      expect(prepAuthed.body.redirectTo).toBe('/workspace?autostart=1');
      expect(ctx.database.getAccountPendingScanUrls(uid)).toEqual([
        'https://linkedin.com/in/maya-chen',
      ]);
    } finally {
      ctx.database.close();
    }
  });

  it('preserves pending_urls_json across external Context.dev OAuth authorize -> callback PKCE exchange', async () => {
    const mockProvider: OAuthProvider = {
      async exchangeAuthorizationCode({ code, codeVerifier }) {
        expect(code).toBe('ext_code_42');
        expect(codeVerifier.length).toBeGreaterThanOrEqual(43);
        return {
          access_token: 'at_ext_1',
          refresh_token: 'rt_ext_1',
          expires_in: 3600,
          organization_id: 'org_ext',
          organization_name: 'External Workspace',
          user: { id: 'usr_ext', email: 'ext@sidequest.dev', name: 'Ext Builder' },
        };
      },
      async refreshAccessToken() {
        throw new Error('unused');
      },
      async revokeToken() {},
    };

    const ctx = createApp({
      config: makeTestConfig({
        CONTEXT_CLIENT_ID: 'cid_ext',
        CONTEXT_CLIENT_SECRET: 'csec_ext',
        CONTEXT_REDIRECT_URI: `${TEST_ORIGIN}/oauth/callback`,
      }),
      oauthProvider: mockProvider,
    });
    const agent = request.agent(ctx.app);

    try {
      await agent
        .post('/auth/context/prepare')
        .set('Origin', TEST_ORIGIN)
        .send({ urls: ['https://github.com/ext-builder', 'https://kitesql.dev'] })
        .expect(200);

      // Redirects to external Context.dev authorize URL with PKCE state
      const startRes = await agent.get('/auth/context/start').expect(302);
      const authLoc = new URL(startRes.headers.location);
      expect(authLoc.origin + authLoc.pathname).toBe('https://www.context.dev/oauth2/authorize');
      const state = authLoc.searchParams.get('state')!;
      expect(state).toBeTruthy();

      // Callback completes PKCE exchange, rotates session, transfers pending_urls_json -> accounts
      const cbRes = await agent
        .get(`/oauth/callback?code=ext_code_42&state=${encodeURIComponent(state)}`)
        .expect(302);
      expect(cbRes.headers.location).toBe('/workspace?autostart=1');

      const me = await agent.get('/api/me').expect(200);
      expect(me.body.authenticated).toBe(true);
      expect(ctx.database.getAccountPendingScanUrls(me.body.account.uid)).toEqual([
        'https://github.com/ext-builder',
        'https://kitesql.dev/',
      ]);
    } finally {
      ctx.database.close();
    }
  });
});
