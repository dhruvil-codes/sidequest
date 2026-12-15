import type { NextFunction, Request, Response } from 'express';
import type { AccountRow, SessionRow, SidequestDatabase } from '../db/database.js';
import { generateSessionId } from '../security/crypto.js';
import { AppError } from '../security/middleware.js';

export const SESSION_COOKIE_NAME = 'sq_sid';
export const SESSION_TTL_MS = 14 * 24 * 60 * 60 * 1000; // 14 days
export const PENDING_OAUTH_TTL_MS = 10 * 60 * 1000; // 10 minutes

declare global {
  namespace Express {
    interface Request {
      account?: AccountRow;
      sessionSid?: string;
    }
  }
}

export function isLocalHttpRequest(req: Request): boolean {
  const forwardedProto = req.get('x-forwarded-proto');
  if (req.secure || forwardedProto === 'https') {
    return false;
  }
  const host = (req.hostname || '').toLowerCase();
  return host === 'localhost' || host === '127.0.0.1' || host === '::1';
}

export function setSessionCookie(res: Response, req: Request, sid: string): void {
  res.cookie(SESSION_COOKIE_NAME, sid, {
    httpOnly: true,
    sameSite: 'lax',
    secure: !isLocalHttpRequest(req),
    path: '/',
    maxAge: SESSION_TTL_MS,
  });
}

export function clearSessionCookie(res: Response, req: Request): void {
  res.clearCookie(SESSION_COOKIE_NAME, {
    httpOnly: true,
    sameSite: 'lax',
    secure: !isLocalHttpRequest(req),
    path: '/',
  });
}

export function getSessionIdFromRequest(req: Request): string | null {
  const raw = req.cookies?.[SESSION_COOKIE_NAME];
  if (typeof raw !== 'string' || raw.length < 16) {
    return null;
  }
  return raw;
}

export function createOrUpdatePendingSession(
  database: SidequestDatabase,
  existingSid: string | null,
  oauthState: string,
  codeVerifier: string,
  nowMs: number = Date.now()
): string {
  const pendingExpiresAt = nowMs + PENDING_OAUTH_TTL_MS;
  const sessionExpiresAt = nowMs + SESSION_TTL_MS;

  if (existingSid) {
    const existing = database.getSession(existingSid);
    if (existing && existing.expires_at > nowMs) {
      database.db
        .prepare(
          `UPDATE sessions
           SET oauth_state = ?, code_verifier = ?, pending_expires_at = ?, expires_at = ?
           WHERE sid = ?`
        )
        .run(oauthState, codeVerifier, pendingExpiresAt, sessionExpiresAt, existingSid);
      return existingSid;
    }
  }

  const newSid = generateSessionId();
  database.db
    .prepare(
      `INSERT INTO sessions (sid, uid, oauth_state, code_verifier, pending_expires_at, expires_at, created_at)
       VALUES (?, NULL, ?, ?, ?, ?, ?)`
    )
    .run(newSid, oauthState, codeVerifier, pendingExpiresAt, sessionExpiresAt, nowMs);
  return newSid;
}

export function savePendingUrlsOnSession(
  database: SidequestDatabase,
  existingSid: string | null,
  pendingUrls: string[],
  nowMs: number = Date.now()
): string {
  const sessionExpiresAt = nowMs + SESSION_TTL_MS;
  const encoded = JSON.stringify(pendingUrls);

  if (existingSid) {
    const existing = database.getSession(existingSid);
    if (existing && existing.expires_at > nowMs) {
      database.db
        .prepare(
          `UPDATE sessions
           SET pending_urls_json = ?, expires_at = ?
           WHERE sid = ?`
        )
        .run(encoded, sessionExpiresAt, existingSid);
      return existingSid;
    }
  }

  const newSid = generateSessionId();
  database.db
    .prepare(
      `INSERT INTO sessions (sid, uid, oauth_state, code_verifier, pending_urls_json, pending_expires_at, expires_at, created_at)
       VALUES (?, NULL, NULL, NULL, ?, NULL, ?, ?)`
    )
    .run(newSid, encoded, sessionExpiresAt, nowMs);
  return newSid;
}

export function clearPendingOAuthFields(database: SidequestDatabase, sid: string): void {
  database.db
    .prepare(
      `UPDATE sessions
       SET oauth_state = NULL, code_verifier = NULL, pending_expires_at = NULL
       WHERE sid = ?`
    )
    .run(sid);
}

export function rotateAuthenticatedSession(
  database: SidequestDatabase,
  oldSid: string,
  uid: string,
  nowMs: number = Date.now(),
  insideTransaction = false
): string {
  const newSid = generateSessionId();
  const expiresAt = nowMs + SESSION_TTL_MS;

  const execRotation = (): void => {
    database.db
      .prepare(
        `INSERT INTO sessions (sid, uid, oauth_state, code_verifier, pending_urls_json, pending_expires_at, expires_at, created_at)
         VALUES (?, ?, NULL, NULL, NULL, NULL, ?, ?)`
      )
      .run(newSid, uid, expiresAt, nowMs);
    database.db.prepare('DELETE FROM sessions WHERE sid = ?').run(oldSid);
  };

  if (insideTransaction) {
    execRotation();
    return newSid;
  }

  database.db.exec('BEGIN IMMEDIATE');
  try {
    execRotation();
    database.db.exec('COMMIT');
  } catch (err) {
    database.db.exec('ROLLBACK');
    throw err;
  }

  return newSid;
}

export function getActiveSessionAndAccount(
  req: Request,
  database: SidequestDatabase,
  nowMs: number = Date.now()
): { session: SessionRow; account: AccountRow } | null {
  const sid = getSessionIdFromRequest(req);
  if (!sid) return null;

  const session = database.getSession(sid);
  if (!session || session.expires_at <= nowMs || !session.uid) {
    return null;
  }

  const account = database.getAccount(session.uid);
  if (!account) {
    return null;
  }

  return { session, account };
}

export function createRequireAuthMiddleware(database: SidequestDatabase) {
  return function requireAuth(req: Request, _res: Response, next: NextFunction): void {
    const resolved = getActiveSessionAndAccount(req, database);
    if (!resolved) {
      next(new AppError(401, 'UNAUTHORIZED', 'Please sign in with Context.dev to continue.'));
      return;
    }
    req.account = resolved.account;
    req.sessionSid = resolved.session.sid;
    next();
  };
}
