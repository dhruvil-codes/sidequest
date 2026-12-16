import { Router, type Request, type Response } from 'express';
import { TelemetryEventRequestSchema } from '../../shared/types.js';
import { createRequireAuthMiddleware } from '../auth/session.js';
import type { AppConfig } from '../config.js';
import type { SidequestDatabase } from '../db/database.js';
import { timingSafeEqualStr } from '../security/crypto.js';
import { AppError, asyncHandler } from '../security/middleware.js';

export function createAdminRouter(deps: {
  config: AppConfig;
  database: SidequestDatabase;
}): Router {
  const { config, database } = deps;
  const router = Router();
  const requireAuth = createRequireAuthMiddleware(database);

  /**
   * Zero-PII founder traction & sustainability metrics.
   * Returns 404 when ADMIN_SECRET is unset/empty so the endpoint never advertises itself.
   */
  router.get(
    '/api/admin/metrics',
    asyncHandler(async (req: Request, res: Response) => {
      const secret = config.adminSecret?.trim() ?? '';
      if (!secret) {
        res.status(404).json({
          error: {
            code: 'NOT_FOUND',
            message: 'API endpoint not found.',
          },
        });
        return;
      }

      const authHeader = req.get('authorization') ?? '';
      const prefix = 'Bearer ';
      if (!authHeader.startsWith(prefix)) {
        res.status(401).json({
          error: {
            code: 'UNAUTHORIZED',
            message: 'Invalid or missing admin credentials.',
          },
        });
        return;
      }

      const candidateToken = authHeader.slice(prefix.length).trim();
      if (!candidateToken || !timingSafeEqualStr(candidateToken, secret)) {
        res.status(401).json({
          error: {
            code: 'UNAUTHORIZED',
            message: 'Invalid or missing admin credentials.',
          },
        });
        return;
      }

      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
      const metrics = database.getAdminMetrics();
      res.status(200).json(metrics);
    })
  );

  /**
   * Lightweight zero-PII client conversion telemetry beacon.
   * Strict Zod allowlist: share_card_exported | upgrade_cta_shown | upgrade_cta_clicked.
   */
  const handleTelemetryEvent = asyncHandler(async (req: Request, res: Response) => {
    const parsed = TelemetryEventRequestSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      throw new AppError(
        400,
        'VALIDATION_ERROR',
        'eventType must be one of share_card_exported, upgrade_cta_shown, or upgrade_cta_clicked.'
      );
    }

    database.recordTelemetryEvent(parsed.data.eventType, 0);
    res.status(200).json({ ok: true });
  });

  router.post('/api/telemetry/event', requireAuth, handleTelemetryEvent);
  router.post('/api/workspace/telemetry', requireAuth, handleTelemetryEvent);

  return router;
}
