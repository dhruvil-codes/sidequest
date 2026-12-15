import { Router, type Request, type Response } from 'express';
import {
  PrepareOAuthRequestSchema,
  type PrepareOAuthResponseDTO,
} from '../../shared/types.js';
import type { AppConfig } from '../config.js';
import { parseStringArrayJson, type SidequestDatabase } from '../db/database.js';
import { canonicalizeUrl } from '../domain/urlDedup.js';
import {
  computeCodeChallengeS256,
  computeUid,
  encryptToken,
  generateCodeVerifier,
  generateState,
  timingSafeEqualStr,
} from '../security/crypto.js';
import { AppError, asyncHandler } from '../security/middleware.js';
import {
  assertSafeHttpsUrlWithDns,
  normalizeAndValidateProfileUrl,
} from '../security/urlValidator.js';
import {
  clearPendingOAuthFields,
  clearSessionCookie,
  createOrUpdatePendingSession,
  createRequireAuthMiddleware,
  getActiveSessionAndAccount,
  getSessionIdFromRequest,
  rotateAuthenticatedSession,
  savePendingUrlsOnSession,
  setSessionCookie,
} from './session.js';
import {
  DemoOAuthProvider,
  type OAuthProvider,
  type TokenManager,
} from './tokenManager.js';

export interface OAuthRouterDeps {
  config: AppConfig;
  database: SidequestDatabase;
  oauthProvider: OAuthProvider;
  tokenManager: TokenManager;
  onDisconnectCleanup?: (accessToken: string, uid: string) => Promise<void>;
  onAccountDisconnected?: (uid: string) => void;
}

export function createOAuthRouter(deps: OAuthRouterDeps): Router {
  const { config, database, oauthProvider, tokenManager } = deps;
  const router = Router();
  const requireAuth = createRequireAuthMiddleware(database);

  const handleStartOAuth = (req: Request, res: Response): void => {
    const state = generateState();
    const codeVerifier = generateCodeVerifier();
    const codeChallenge = computeCodeChallengeS256(codeVerifier);

    const existingSid = getSessionIdFromRequest(req);
    const sid = createOrUpdatePendingSession(database, existingSid, state, codeVerifier);
    setSessionCookie(res, req, sid);

    if (config.demoMode && oauthProvider instanceof DemoOAuthProvider) {
      if (req.query.simulate === 'decline') {
        const params = new URLSearchParams({
          error: 'access_denied',
          state,
        });
        res.redirect(302, `/oauth/callback?${params.toString()}`);
        return;
      }
      const code = oauthProvider.registerDemoCode(codeChallenge, config.contextRedirectUri);
      const params = new URLSearchParams({
        code,
        state,
      });
      res.redirect(302, `/oauth/callback?${params.toString()}`);
      return;
    }

    const authUrl = new URL(config.contextAuthorizeUrl);
    authUrl.searchParams.set('response_type', 'code');
    authUrl.searchParams.set('client_id', config.contextClientId);
    authUrl.searchParams.set('redirect_uri', config.contextRedirectUri);
    authUrl.searchParams.set('scope', config.contextScopes);
    authUrl.searchParams.set('state', state);
    authUrl.searchParams.set('code_challenge', codeChallenge);
    authUrl.searchParams.set('code_challenge_method', 'S256');

    res.redirect(302, authUrl.toString());
  };

  router.post(
    '/auth/context/prepare',
    asyncHandler(async (req: Request, res: Response) => {
      const parsed = PrepareOAuthRequestSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(
          400,
          'VALIDATION_ERROR',
          parsed.error.issues[0]?.message || 'Please enter at least one valid public URL.'
        );
      }

      const validatedUrls: string[] = [];
      const seenCanonical = new Set<string>();
      for (const rawUrl of parsed.data.urls) {
        const normalized = normalizeAndValidateProfileUrl(rawUrl);
        const safeUrl = await assertSafeHttpsUrlWithDns(normalized, {
          checkDns: !config.demoMode,
        });
        const canonical = canonicalizeUrl(safeUrl);
        if (!seenCanonical.has(canonical)) {
          seenCanonical.add(canonical);
          validatedUrls.push(safeUrl);
        }
      }

      const active = getActiveSessionAndAccount(req, database);
      if (active) {
        database.setAccountPendingScanUrls(active.account.uid, validatedUrls);
        const body: PrepareOAuthResponseDTO = {
          ok: true,
          urls: validatedUrls,
          alreadyAuthenticated: true,
          redirectTo: '/workspace?autostart=1',
        };
        res.status(200).json(body);
        return;
      }

      const existingSid = getSessionIdFromRequest(req);
      const sid = savePendingUrlsOnSession(database, existingSid, validatedUrls);
      setSessionCookie(res, req, sid);

      const body: PrepareOAuthResponseDTO = {
        ok: true,
        urls: validatedUrls,
        alreadyAuthenticated: false,
        redirectTo: '/auth/context/start',
      };
      res.status(200).json(body);
    })
  );

  router.get('/auth/context/start', handleStartOAuth);
  router.get('/auth/login', handleStartOAuth);

  router.get(
    '/oauth/callback',
    asyncHandler(async (req: Request, res: Response) => {
      const sid = getSessionIdFromRequest(req);
      const queryState = typeof req.query.state === 'string' ? req.query.state : '';
      const queryError = typeof req.query.error === 'string' ? req.query.error : '';
      const queryCode = typeof req.query.code === 'string' ? req.query.code : '';

      if (!sid || !queryState) {
        res.redirect(302, '/?auth_error=invalid_state');
        return;
      }

      const session = database.getSession(sid);
      const now = Date.now();

      // CRITICAL: verify state & expiry BEFORE clearing or mutating any session fields.
      if (
        !session ||
        !session.oauth_state ||
        !session.code_verifier ||
        !session.pending_expires_at ||
        session.pending_expires_at <= now ||
        !timingSafeEqualStr(queryState, session.oauth_state)
      ) {
        res.redirect(302, '/?auth_error=invalid_state');
        return;
      }

      if (queryError) {
        clearPendingOAuthFields(database, sid);
        if (queryError === 'access_denied') {
          res.redirect(302, '/?declined=1');
          return;
        }
        res.redirect(302, '/?auth_error=oauth_failed');
        return;
      }

      if (!queryCode) {
        clearPendingOAuthFields(database, sid);
        res.redirect(302, '/?auth_error=missing_code');
        return;
      }

      // Single-use consumption of pending OAuth state before token exchange;
      // capture prepared URLs before session rotation deletes the old sid.
      const codeVerifier = session.code_verifier;
      const pendingUrls = parseStringArrayJson(session.pending_urls_json);
      const pendingUrlsJson = pendingUrls.length > 0 ? JSON.stringify(pendingUrls) : null;
      clearPendingOAuthFields(database, sid);

      let tokenResp;
      try {
        tokenResp = await oauthProvider.exchangeAuthorizationCode({
          code: queryCode,
          codeVerifier,
          redirectUri: config.contextRedirectUri,
        });
      } catch {
        res.redirect(302, '/?auth_error=token_exchange_failed');
        return;
      }

      const uid = computeUid(tokenResp.organization_id, tokenResp.user.id);
      const accessTokenEnc = encryptToken(tokenResp.access_token, config.dataKey, uid);
      const refreshTokenEnc = tokenResp.refresh_token
        ? encryptToken(tokenResp.refresh_token, config.dataKey, uid)
        : null;
      const tokenExpiresAt = now + (tokenResp.expires_in ?? 3600) * 1000;

      let newSid: string;
      database.db.exec('BEGIN IMMEDIATE');
      try {
        const existingAccount = database.getAccount(uid);
        if (existingAccount) {
          database.db
            .prepare(
              `UPDATE accounts
               SET user_email = ?,
                   user_name = ?,
                   org_name = ?,
                   access_token_enc = ?,
                   refresh_token_enc = COALESCE(?, refresh_token_enc),
                   token_expires_at = ?,
                   needs_reconnect = 0,
                   pending_scan_urls_json = COALESCE(?, pending_scan_urls_json),
                   updated_at = ?
               WHERE uid = ?`
            )
            .run(
              tokenResp.user.email ?? existingAccount.user_email,
              tokenResp.user.name ?? existingAccount.user_name,
              tokenResp.organization_name ?? existingAccount.org_name,
              accessTokenEnc,
              refreshTokenEnc,
              tokenExpiresAt,
              pendingUrlsJson,
              now,
              uid
            );
        } else {
          database.db
            .prepare(
              `INSERT INTO accounts (
                 uid, organization_id, user_id, user_email, user_name, org_name,
                 access_token_enc, refresh_token_enc, token_expires_at, needs_reconnect,
                 pending_scan_urls_json, monitors_json, demo_credits_remaining, demo_credits_limit,
                 created_at, updated_at
               ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, '[]', 850, 1000, ?, ?)`
            )
            .run(
              uid,
              tokenResp.organization_id,
              tokenResp.user.id,
              tokenResp.user.email ?? '',
              tokenResp.user.name ?? 'Builder',
              tokenResp.organization_name ?? 'Context Workspace',
              accessTokenEnc,
              refreshTokenEnc,
              tokenExpiresAt,
              pendingUrlsJson,
              now,
              now
            );
        }

        newSid = rotateAuthenticatedSession(database, sid, uid, now, true);
        database.db.exec('COMMIT');
      } catch (err) {
        database.db.exec('ROLLBACK');
        throw err;
      }

      setSessionCookie(res, req, newSid);

      const transferredUrls = database.getAccountPendingScanUrls(uid);
      res.redirect(302, transferredUrls.length > 0 ? '/workspace?autostart=1' : '/workspace');
    })
  );

  router.post(
    '/auth/disconnect',
    requireAuth,
    asyncHandler(async (req: Request, res: Response) => {
      const uid = req.account!.uid;
      await tokenManager.revokeAndDisconnect(uid, deps.onDisconnectCleanup);
      deps.onAccountDisconnected?.(uid);
      clearSessionCookie(res, req);
      res.status(200).json({ ok: true });
    })
  );

  return router;
}
