import { Router, type Request, type Response } from 'express';
import { DemoCreditsRequestSchema } from '../../shared/types.js';
import { createRequireAuthMiddleware } from '../auth/session.js';
import type { ContextDevClient } from '../context/client.js';
import type { SidequestDatabase } from '../db/database.js';
import { AppError, asyncHandler } from '../security/middleware.js';

/**
 * Demo-only routes mounted STRICTLY when DEMO_MODE=true.
 */
export function createDemoRouter(deps: {
  database: SidequestDatabase;
  contextClient: ContextDevClient;
}): Router {
  const { database, contextClient } = deps;
  const router = Router();
  const requireAuth = createRequireAuthMiddleware(database);

  router.post(
    '/api/demo/credits',
    requireAuth,
    asyncHandler(async (req: Request, res: Response) => {
      const parsed = DemoCreditsRequestSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(
          400,
          'VALIDATION_ERROR',
          'creditsRemaining must be a non-negative integer.'
        );
      }

      const uid = req.account!.uid;
      database.db
        .prepare('UPDATE accounts SET demo_credits_remaining = ?, updated_at = ? WHERE uid = ?')
        .run(parsed.data.creditsRemaining, Date.now(), uid);

      contextClient.invalidateUsage(uid);
      const usage = await contextClient.getUsage(uid, { forceRefresh: true });
      res.status(200).json({ usage });
    })
  );

  return router;
}
