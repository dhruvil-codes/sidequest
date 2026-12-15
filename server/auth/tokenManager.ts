import crypto from 'node:crypto';
import type { AppConfig } from '../config.js';
import type { SidequestDatabase } from '../db/database.js';
import {
  computeCodeChallengeS256,
  decryptToken,
  encryptToken,
} from '../security/crypto.js';
import { AppError, NeedsReconnectError } from '../security/middleware.js';

export interface OAuthTokenResponse {
  access_token: string;
  refresh_token?: string;
  expires_in?: number;
  token_type?: string;
  organization_id: string;
  organization_name?: string;
  user: {
    id: string;
    email?: string;
    name?: string;
  };
}

export class InvalidGrantError extends Error {
  constructor(message = 'invalid_grant') {
    super(message);
    this.name = 'InvalidGrantError';
  }
}

export class UpstreamUnauthorizedError extends Error {
  constructor(message = 'Upstream returned HTTP 401') {
    super(message);
    this.name = 'UpstreamUnauthorizedError';
  }
}

export interface OAuthProvider {
  exchangeAuthorizationCode(params: {
    code: string;
    codeVerifier: string;
    redirectUri: string;
  }): Promise<OAuthTokenResponse>;

  refreshAccessToken(params: {
    refreshToken: string;
  }): Promise<OAuthTokenResponse>;

  revokeToken(params: {
    token: string;
    tokenTypeHint?: 'refresh_token' | 'access_token';
  }): Promise<void>;
}

/**
 * Strict per-uid FIFO async mutex ensuring at most one token refresh or
 * critical auth mutation executes at a time for a given account.
 */
export class PerUserMutex {
  private readonly chains = new Map<string, Promise<void>>();

  async run<T>(uid: string, fn: () => Promise<T>): Promise<T> {
    const prev = this.chains.get(uid) ?? Promise.resolve();
    let release!: () => void;
    const next = new Promise<void>((resolve) => {
      release = resolve;
    });
    const tail = prev.then(() => next);
    this.chains.set(uid, tail);

    await prev;
    try {
      return await fn();
    } finally {
      release();
      if (this.chains.get(uid) === tail) {
        this.chains.delete(uid);
      }
    }
  }
}

export class LiveOAuthProvider implements OAuthProvider {
  constructor(
    private readonly config: AppConfig,
    private readonly fetchImpl: typeof fetch = fetch
  ) {}

  async exchangeAuthorizationCode(params: {
    code: string;
    codeVerifier: string;
    redirectUri: string;
  }): Promise<OAuthTokenResponse> {
    const body = new URLSearchParams({
      grant_type: 'authorization_code',
      code: params.code,
      redirect_uri: params.redirectUri,
      client_id: this.config.contextClientId,
      client_secret: this.config.contextClientSecret,
      code_verifier: params.codeVerifier,
    });

    const resp = await this.fetchImpl(this.config.contextTokenUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Accept: 'application/json',
      },
      body: body.toString(),
    });

    const data = (await resp.json().catch(() => ({}))) as Record<string, unknown>;
    if (!resp.ok) {
      if (data.error === 'invalid_grant') {
        throw new InvalidGrantError(String(data.error_description || 'invalid_grant'));
      }
      throw new AppError(
        502,
        'OAUTH_TOKEN_EXCHANGE_FAILED',
        String(data.error_description || data.error || 'Failed to exchange OAuth code.')
      );
    }

    return normalizeOAuthTokenPayload(data);
  }

  async refreshAccessToken(params: { refreshToken: string }): Promise<OAuthTokenResponse> {
    const body = new URLSearchParams({
      grant_type: 'refresh_token',
      refresh_token: params.refreshToken,
      client_id: this.config.contextClientId,
      client_secret: this.config.contextClientSecret,
    });

    const resp = await this.fetchImpl(this.config.contextTokenUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Accept: 'application/json',
      },
      body: body.toString(),
    });

    const data = (await resp.json().catch(() => ({}))) as Record<string, unknown>;
    if (!resp.ok) {
      if (resp.status === 400 || resp.status === 401 || data.error === 'invalid_grant') {
        if (data.error === 'invalid_grant' || resp.status === 401) {
          throw new InvalidGrantError(String(data.error_description || 'invalid_grant'));
        }
      }
      throw new AppError(
        502,
        'OAUTH_REFRESH_FAILED',
        String(data.error_description || data.error || 'Failed to refresh Context.dev token.')
      );
    }

    return normalizeOAuthTokenPayload(data);
  }

  async revokeToken(params: {
    token: string;
    tokenTypeHint?: 'refresh_token' | 'access_token';
  }): Promise<void> {
    const body = new URLSearchParams({
      token: params.token,
      client_id: this.config.contextClientId,
      client_secret: this.config.contextClientSecret,
    });
    if (params.tokenTypeHint) {
      body.set('token_type_hint', params.tokenTypeHint);
    }

    await this.fetchImpl(this.config.contextRevokeUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Accept: 'application/json',
      },
      body: body.toString(),
    }).catch(() => undefined);
  }
}

function normalizeOAuthTokenPayload(data: Record<string, unknown>): OAuthTokenResponse {
  const userObj = (data.user as Record<string, unknown> | undefined) ?? {};
  const organizationId = String(
    data.organization_id ??
      (data.organization as Record<string, unknown> | undefined)?.id ??
      ''
  );
  const userId = String(userObj.id ?? data.user_id ?? data.sub ?? '');
  const accessToken = String(data.access_token ?? '');

  if (!accessToken || !organizationId || !userId) {
    throw new AppError(
      502,
      'OAUTH_INVALID_PAYLOAD',
      'Context.dev token response was missing required identity fields.'
    );
  }

  return {
    access_token: accessToken,
    refresh_token: typeof data.refresh_token === 'string' ? data.refresh_token : undefined,
    expires_in: typeof data.expires_in === 'number' ? data.expires_in : 3600,
    token_type: typeof data.token_type === 'string' ? data.token_type : 'Bearer',
    organization_id: organizationId,
    organization_name:
      typeof data.organization_name === 'string'
        ? data.organization_name
        : typeof (data.organization as Record<string, unknown> | undefined)?.name === 'string'
          ? String((data.organization as Record<string, unknown>).name)
          : 'Context Workspace',
    user: {
      id: userId,
      email: typeof userObj.email === 'string' ? userObj.email : '',
      name: typeof userObj.name === 'string' ? userObj.name : 'Builder',
    },
  };
}

/**
 * Deterministic offline OAuth provider for DEMO_MODE=true that still enforces real
 * RFC 7636 PKCE S256 verification and single-use rotating refresh tokens.
 */
export class DemoOAuthProvider implements OAuthProvider {
  private readonly pendingCodes = new Map<
    string,
    { codeChallenge: string; redirectUri: string; expiresAt: number }
  >();
  private readonly activeRefreshTokens = new Set<string>();
  public readonly revokedTokens: string[] = [];
  private tokenSeq = 0;

  registerDemoCode(codeChallenge: string, redirectUri: string): string {
    const code = `demo_code_${crypto.randomBytes(16).toString('base64url')}`;
    this.pendingCodes.set(code, {
      codeChallenge,
      redirectUri,
      expiresAt: Date.now() + 10 * 60 * 1000,
    });
    return code;
  }

  async exchangeAuthorizationCode(params: {
    code: string;
    codeVerifier: string;
    redirectUri: string;
  }): Promise<OAuthTokenResponse> {
    const entry = this.pendingCodes.get(params.code);
    this.pendingCodes.delete(params.code);

    if (!entry || entry.expiresAt <= Date.now()) {
      throw new InvalidGrantError('Demo authorization code expired or unknown');
    }
    if (entry.redirectUri !== params.redirectUri) {
      throw new InvalidGrantError('redirect_uri mismatch');
    }

    const computedChallenge = computeCodeChallengeS256(params.codeVerifier);
    if (computedChallenge !== entry.codeChallenge) {
      throw new InvalidGrantError('PKCE code_verifier did not match code_challenge');
    }

    const seq = ++this.tokenSeq;
    const refreshToken = `demo_rt_${seq}_${crypto.randomBytes(8).toString('hex')}`;
    this.activeRefreshTokens.add(refreshToken);

    return {
      access_token: `demo_at_${seq}_${crypto.randomBytes(8).toString('hex')}`,
      refresh_token: refreshToken,
      expires_in: 3600,
      token_type: 'Bearer',
      organization_id: 'org_sidequest_demo',
      organization_name: 'Sidequest Builders',
      user: {
        id: 'usr_maya_chen',
        email: 'maya@sidequest.dev',
        name: 'Maya Chen',
      },
    };
  }

  async refreshAccessToken(params: { refreshToken: string }): Promise<OAuthTokenResponse> {
    if (!this.activeRefreshTokens.has(params.refreshToken)) {
      throw new InvalidGrantError('Refresh token has already been rotated or revoked');
    }
    this.activeRefreshTokens.delete(params.refreshToken);

    const seq = ++this.tokenSeq;
    const nextRefreshToken = `demo_rt_${seq}_${crypto.randomBytes(8).toString('hex')}`;
    this.activeRefreshTokens.add(nextRefreshToken);

    return {
      access_token: `demo_at_${seq}_${crypto.randomBytes(8).toString('hex')}`,
      refresh_token: nextRefreshToken,
      expires_in: 3600,
      token_type: 'Bearer',
      organization_id: 'org_sidequest_demo',
      organization_name: 'Sidequest Builders',
      user: {
        id: 'usr_maya_chen',
        email: 'maya@sidequest.dev',
        name: 'Maya Chen',
      },
    };
  }

  async revokeToken(params: {
    token: string;
    tokenTypeHint?: 'refresh_token' | 'access_token';
  }): Promise<void> {
    this.activeRefreshTokens.delete(params.token);
    this.revokedTokens.push(params.token);
  }
}

export class TokenManager {
  private readonly mutex = new PerUserMutex();
  private readonly refreshWindowMs: number;

  constructor(
    private readonly database: SidequestDatabase,
    private readonly dataKey: Buffer,
    private readonly oauthProvider: OAuthProvider,
    options?: { refreshWindowMs?: number }
  ) {
    this.refreshWindowMs = options?.refreshWindowMs ?? 60_000;
  }

  async executeWithToken<T>(
    uid: string,
    callApi: (accessToken: string) => Promise<T>
  ): Promise<T> {
    const token = await this.getValidAccessToken(uid);
    try {
      return await callApi(token);
    } catch (err) {
      if (!(err instanceof UpstreamUnauthorizedError)) {
        throw err;
      }
      // Force one serialized refresh (or reuse a token that rotated while waiting)
      const freshToken = await this.refreshUnderLock(uid, token);
      try {
        return await callApi(freshToken);
      } catch (retryErr) {
        if (retryErr instanceof UpstreamUnauthorizedError) {
          this.markNeedsReconnect(uid);
          throw new NeedsReconnectError();
        }
        throw retryErr;
      }
    }
  }

  async getValidAccessToken(uid: string): Promise<string> {
    const account = this.database.getAccount(uid);
    if (!account) {
      throw new AppError(401, 'UNAUTHORIZED', 'Account not found. Please sign in again.');
    }
    if (account.needs_reconnect === 1) {
      throw new NeedsReconnectError();
    }

    const now = Date.now();
    if (account.access_token_enc && account.token_expires_at > now + this.refreshWindowMs) {
      return decryptToken(account.access_token_enc, this.dataKey, uid);
    }

    return this.refreshUnderLock(uid, null);
  }

  private async refreshUnderLock(
    uid: string,
    failedAccessToken: string | null
  ): Promise<string> {
    return this.mutex.run(uid, async () => {
      // Re-read fresh account state from SQLite inside the mutex
      const account = this.database.getAccount(uid);
      if (!account) {
        throw new AppError(401, 'UNAUTHORIZED', 'Account not found.');
      }
      if (account.needs_reconnect === 1) {
        throw new NeedsReconnectError();
      }

      const now = Date.now();
      if (account.access_token_enc && account.token_expires_at > now + this.refreshWindowMs) {
        const currentAccess = decryptToken(account.access_token_enc, this.dataKey, uid);
        if (failedAccessToken === null || currentAccess !== failedAccessToken) {
          return currentAccess;
        }
      }

      if (!account.refresh_token_enc) {
        this.markNeedsReconnect(uid);
        throw new NeedsReconnectError();
      }

      let refreshToken: string;
      try {
        refreshToken = decryptToken(account.refresh_token_enc, this.dataKey, uid);
      } catch {
        this.markNeedsReconnect(uid);
        throw new NeedsReconnectError();
      }

      let fresh: OAuthTokenResponse;
      try {
        fresh = await this.oauthProvider.refreshAccessToken({ refreshToken });
      } catch (err) {
        if (err instanceof InvalidGrantError) {
          this.markNeedsReconnect(uid);
          throw new NeedsReconnectError();
        }
        throw err;
      }

      // Organization pinning assertion
      if (fresh.organization_id !== account.organization_id) {
        this.markNeedsReconnect(uid);
        throw new NeedsReconnectError(
          'Context.dev workspace mismatch detected. Please reconnect your account.'
        );
      }

      const nextAccessEnc = encryptToken(fresh.access_token, this.dataKey, uid);
      const nextRefreshEnc = fresh.refresh_token
        ? encryptToken(fresh.refresh_token, this.dataKey, uid)
        : account.refresh_token_enc;
      const expiresInSec = fresh.expires_in ?? 3600;
      const nextExpiresAt = Date.now() + expiresInSec * 1000;

      // Persist rotated tokens immediately before releasing the lock
      this.database.db
        .prepare(
          `UPDATE accounts
           SET access_token_enc = ?,
               refresh_token_enc = ?,
               token_expires_at = ?,
               needs_reconnect = 0,
               updated_at = ?
           WHERE uid = ?`
        )
        .run(nextAccessEnc, nextRefreshEnc, nextExpiresAt, Date.now(), uid);

      return fresh.access_token;
    });
  }

  markNeedsReconnect(uid: string): void {
    this.database.db
      .prepare(
        `UPDATE accounts
         SET needs_reconnect = 1,
             access_token_enc = NULL,
             refresh_token_enc = NULL,
             token_expires_at = 0,
             updated_at = ?
         WHERE uid = ?`
      )
      .run(Date.now(), uid);
  }

  async revokeAndDisconnect(
    uid: string,
    cleanupMonitors?: (accessToken: string, uid: string) => Promise<void>
  ): Promise<void> {
    await this.mutex.run(uid, async () => {
      const account = this.database.getAccount(uid);
      if (!account) return;

      let accessToken: string | null = null;
      let refreshToken: string | null = null;

      if (account.access_token_enc) {
        try {
          accessToken = decryptToken(account.access_token_enc, this.dataKey, uid);
        } catch {
          accessToken = null;
        }
      }
      if (account.refresh_token_enc) {
        try {
          refreshToken = decryptToken(account.refresh_token_enc, this.dataKey, uid);
        } catch {
          refreshToken = null;
        }
      }

      if (cleanupMonitors && accessToken) {
        await cleanupMonitors(accessToken, uid).catch(() => undefined);
      }

      if (refreshToken) {
        await this.oauthProvider
          .revokeToken({ token: refreshToken, tokenTypeHint: 'refresh_token' })
          .catch(() => undefined);
      }
      if (accessToken) {
        await this.oauthProvider
          .revokeToken({ token: accessToken, tokenTypeHint: 'access_token' })
          .catch(() => undefined);
      }

      this.database.db.exec('BEGIN IMMEDIATE');
      try {
        this.database.db.prepare('DELETE FROM sessions WHERE uid = ?').run(uid);
        this.database.db.prepare('DELETE FROM accounts WHERE uid = ?').run(uid);
        this.database.db.exec('COMMIT');
      } catch (err) {
        this.database.db.exec('ROLLBACK');
        throw err;
      }
    });
  }
}
