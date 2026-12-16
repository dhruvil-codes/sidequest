import type { NextFunction, Request, Response } from 'express';
import { CONTEXT_BILLING_URL, type ApiErrorBody } from '../../shared/types.js';
import { InvalidUrlError } from './urlValidator.js';

export class AppError extends Error {
  public readonly statusCode: number;
  public readonly code: string;
  public readonly needsReconnect?: boolean;
  public readonly lowCredits?: boolean;
  public readonly details?: Record<string, unknown>;

  constructor(
    statusCode: number,
    code: string,
    message: string,
    extra?: {
      needsReconnect?: boolean;
      lowCredits?: boolean;
      details?: Record<string, unknown>;
    }
  ) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.code = code;
    this.needsReconnect = extra?.needsReconnect;
    this.lowCredits = extra?.lowCredits;
    this.details = extra?.details;
  }
}

export class NeedsReconnectError extends AppError {
  constructor(
    message = 'Your Context.dev session expired. Reconnect to resume live discovery.'
  ) {
    super(401, 'NEEDS_RECONNECT', message, { needsReconnect: true });
    this.name = 'NeedsReconnectError';
  }
}

export class LowCreditsError extends AppError {
  constructor(creditsRemaining: number, required = 100) {
    super(
      402,
      'USAGE_EXCEEDED',
      `You need at least ${required} credits for this action (currently ${creditsRemaining} remaining).`,
      {
        lowCredits: true,
        details: {
          creditsRemaining,
          creditsRequired: required,
          required,
          upgradeUrl: CONTEXT_BILLING_URL,
        },
      }
    );
    this.name = 'LowCreditsError';
  }
}

export class MonitorLimitError extends AppError {
  constructor(limit: number) {
    super(
      409,
      'MONITOR_LIMIT_REACHED',
      `You can keep up to ${limit} active monitors on this workspace.`,
      {
        details: {
          limit,
          upgradeUrl: CONTEXT_BILLING_URL,
        },
      }
    );
    this.name = 'MonitorLimitError';
  }
}

export class ScanInProgressError extends AppError {
  constructor() {
    super(
      409,
      'SCAN_IN_PROGRESS',
      'A discovery scan is already running for your account. Please wait for it to finish.'
    );
    this.name = 'ScanInProgressError';
  }
}

const CSP_HEADER = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com data:",
  "img-src 'self' data: https: blob:",
  "connect-src 'self'",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join('; ');

export function securityHeadersMiddleware(
  _req: Request,
  res: Response,
  next: NextFunction
): void {
  res.setHeader('Content-Security-Policy', CSP_HEADER);
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  next();
}

export function noStoreMiddleware(_req: Request, res: Response, next: NextFunction): void {
  res.setHeader('Cache-Control', 'no-store, private');
  res.setHeader('Pragma', 'no-cache');
  next();
}

const MUTATING_METHODS = new Set(['POST', 'PATCH', 'PUT', 'DELETE']);

export function createCsrfOriginMiddleware(appOrigin: string) {
  let configuredOrigin: string;
  try {
    configuredOrigin = new URL(appOrigin).origin;
  } catch {
    configuredOrigin = appOrigin;
  }

  return function csrfOriginMiddleware(req: Request, res: Response, next: NextFunction): void {
    if (!MUTATING_METHODS.has(req.method.toUpperCase())) {
      next();
      return;
    }

    const originHeader = req.get('origin');
    const refererHeader = req.get('referer');

    let requestOrigin: string | null = null;
    if (originHeader) {
      try {
        requestOrigin = new URL(originHeader).origin;
      } catch {
        requestOrigin = null;
      }
    } else if (refererHeader) {
      try {
        requestOrigin = new URL(refererHeader).origin;
      } catch {
        requestOrigin = null;
      }
    }

    const host = req.get('host');
    const selfOrigin = host ? `${req.protocol}://${host}` : null;

    if (!requestOrigin || (requestOrigin !== configuredOrigin && requestOrigin !== selfOrigin)) {
      const body: ApiErrorBody = {
        error: {
          code: 'CSRF_ORIGIN_MISMATCH',
          message: 'Cross-origin request blocked.',
        },
      };
      res.status(403).json(body);
      return;
    }

    next();
  };
}

export function asyncHandler(
  fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>
) {
  return (req: Request, res: Response, next: NextFunction): void => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

export function errorHandlerMiddleware(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction
): void {
  if (err instanceof AppError) {
    const body: ApiErrorBody = {
      error: {
        code: err.code,
        message: err.message,
        ...(err.needsReconnect ? { needsReconnect: true } : {}),
        ...(err.lowCredits ? { lowCredits: true } : {}),
        ...(err.details ? { details: err.details } : {}),
      },
    };
    res.status(err.statusCode).json(body);
    return;
  }

  if (err instanceof InvalidUrlError) {
    const body: ApiErrorBody = {
      error: {
        code: err.code,
        message: err.message,
      },
    };
    res.status(err.statusCode).json(body);
    return;
  }

  if (err && typeof err === 'object' && 'type' in err) {
    const errType = (err as { type?: string }).type;
    if (errType === 'entity.parse.failed') {
      const body: ApiErrorBody = {
        error: {
          code: 'INVALID_JSON',
          message: 'Request body must be valid JSON.',
        },
      };
      res.status(400).json(body);
      return;
    }
    if (errType === 'entity.too.large') {
      const body: ApiErrorBody = {
        error: {
          code: 'PAYLOAD_TOO_LARGE',
          message: 'Request payload exceeds the maximum allowed size.',
        },
      };
      res.status(413).json(body);
      return;
    }
  }

  const message =
    err instanceof Error && process.env.NODE_ENV !== 'production'
      ? err.message
      : 'An unexpected server error occurred.';
  const body: ApiErrorBody = {
    error: {
      code: 'INTERNAL_ERROR',
      message,
    },
  };
  res.status(500).json(body);
}
