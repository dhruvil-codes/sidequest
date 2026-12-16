import { Router, type Request, type Response } from 'express';
import type { MeResponseDTO, UsageDTO } from '../../shared/types.js';
import { getActiveSessionAndAccount } from '../auth/session.js';
import type { AppConfig } from '../config.js';
import type { ContextDevClient } from '../context/client.js';
import type { SidequestDatabase } from '../db/database.js';
import { asyncHandler, NeedsReconnectError } from '../security/middleware.js';

export function createMeRouter(deps: {
  config: AppConfig;
  database: SidequestDatabase;
  contextClient: ContextDevClient;
}): Router {
  const { config, database, contextClient } = deps;
  const router = Router();

  router.get(
    '/api/me',
    asyncHandler(async (req: Request, res: Response) => {
      const logoLinkEnabled = config.contextLogoClientId.trim().length > 0;
      const resolved = getActiveSessionAndAccount(req, database);
      if (!resolved) {
        const body: MeResponseDTO = {
          authenticated: false,
          demoMode: config.demoMode,
          account: null,
          usage: null,
          logoLinkEnabled,
          logoClientIdConfigured: logoLinkEnabled,
        };
        res.status(200).json(body);
        return;
      }

      let { account } = resolved;
      let usage: UsageDTO | null = null;
      let needsReconnect = account.needs_reconnect === 1;

      if (!needsReconnect) {
        try {
          usage = await contextClient.getUsage(account.uid);
        } catch (err) {
          if (err instanceof NeedsReconnectError) {
            needsReconnect = true;
            account = database.getAccount(account.uid) ?? account;
          } else {
            usage = null;
          }
        }
      }

      const body: MeResponseDTO = {
        authenticated: true,
        demoMode: config.demoMode,
        account: {
          uid: account.uid,
          userName: account.user_name,
          userEmail: account.user_email,
          orgName: account.org_name,
          onboarded: Boolean(account.onboarded_at),
          needsReconnect,
        },
        usage,
        logoLinkEnabled,
        logoClientIdConfigured: logoLinkEnabled,
      };
      res.status(200).json(body);
    })
  );

  return router;
}
