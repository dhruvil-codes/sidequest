import { Router, type Request, type Response } from 'express';
import { SetupScanRequestSchema } from '../../shared/types.js';
import { createRequireAuthMiddleware } from '../auth/session.js';
import type { SidequestDatabase } from '../db/database.js';
import type { DiscoveryService } from '../domain/discoveryService.js';
import { AppError, asyncHandler } from '../security/middleware.js';

export function createSetupRouter(deps: {
  database: SidequestDatabase;
  discoveryService: DiscoveryService;
}): Router {
  const { database, discoveryService } = deps;
  const router = Router();
  const requireAuth = createRequireAuthMiddleware(database);

  router.post(
    '/api/setup/scan',
    requireAuth,
    asyncHandler(async (req: Request, res: Response) => {
      const parsed = SetupScanRequestSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(
          400,
          'VALIDATION_ERROR',
          parsed.error.issues[0]?.message || 'Invalid setup input.'
        );
      }

      const uid = req.account!.uid;
      const { scan } = await discoveryService.startSetupScan(uid, parsed.data);

      if (parsed.data.wait) {
        res.status(200).json({ status: scan.status, scan });
        return;
      }

      res.status(202).json({ status: 'running', scan });
    })
  );

  router.get(
    '/api/setup/scan/status',
    requireAuth,
    asyncHandler(async (req: Request, res: Response) => {
      const uid = req.account!.uid;
      const status = discoveryService.getScanStatus(uid);
      res.status(200).json(status);
    })
  );

  return router;
}
