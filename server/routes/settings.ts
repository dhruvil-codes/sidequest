import { Router, type Request, type Response } from 'express';
import {
  CreateMonitorRequestSchema,
  MAX_MONITORS,
  RescanProfileRequestSchema,
  UpdateMonitorRequestSchema,
  UpdateProfileRequestSchema,
  type BuilderProfileDTO,
  type MonitorDTO,
  type SettingsResponseDTO,
  type UsageDTO,
} from '../../shared/types.js';
import { createRequireAuthMiddleware } from '../auth/session.js';
import type { AppConfig } from '../config.js';
import type { ContextDevClient } from '../context/client.js';
import type { SidequestDatabase } from '../db/database.js';
import type { DiscoveryService } from '../domain/discoveryService.js';
import {
  AppError,
  asyncHandler,
  MonitorLimitError,
  NeedsReconnectError,
} from '../security/middleware.js';
import { assertSafeHttpsUrlWithDns } from '../security/urlValidator.js';

export function createSettingsRouter(deps: {
  config: AppConfig;
  database: SidequestDatabase;
  contextClient: ContextDevClient;
  discoveryService: DiscoveryService;
}): Router {
  const { config, database, contextClient, discoveryService } = deps;
  const router = Router();
  const requireAuth = createRequireAuthMiddleware(database);

  router.get(
    '/api/settings',
    requireAuth,
    asyncHandler(async (req: Request, res: Response) => {
      const account = req.account!;
      const uid = account.uid;

      const profile = discoveryService.parseProfile(account.profile_json, account.profile_url);
      const preferences = discoveryService.parsePreferences(account.preferences_json);

      let monitors: MonitorDTO[] = [];
      let usage: UsageDTO | null = null;
      let needsReconnect = account.needs_reconnect === 1;

      if (!needsReconnect) {
        try {
          monitors = await contextClient.listMonitors(uid);
        } catch (err) {
          if (err instanceof NeedsReconnectError) needsReconnect = true;
        }
        try {
          usage = await contextClient.getUsage(uid);
        } catch (err) {
          if (err instanceof NeedsReconnectError) needsReconnect = true;
        }
      }

      const body: SettingsResponseDTO = {
        profile,
        preferences,
        monitors,
        maxMonitors: MAX_MONITORS,
        account: {
          uid: account.uid,
          userName: account.user_name,
          userEmail: account.user_email,
          orgName: account.org_name,
          onboarded: Boolean(account.onboarded_at),
          needsReconnect,
        },
        usage,
      };
      res.status(200).json(body);
    })
  );

  router.patch(
    '/api/settings/profile',
    requireAuth,
    asyncHandler(async (req: Request, res: Response) => {
      const parsed = UpdateProfileRequestSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(
          400,
          'VALIDATION_ERROR',
          parsed.error.issues[0]?.message || 'Invalid profile update.'
        );
      }

      const account = req.account!;
      const uid = account.uid;

      const existingProfile = discoveryService.parseProfile(
        account.profile_json,
        account.profile_url
      );
      const existingPrefs = discoveryService.parsePreferences(account.preferences_json);

      const nextProfile: BuilderProfileDTO = {
        profileUrl: existingProfile?.profileUrl || account.profile_url || '',
        sources: existingProfile?.sources ?? [],
        startups: existingProfile?.startups ?? [],
        handle: existingProfile?.handle || account.user_name || 'builder',
        bio: existingProfile?.bio || '',
        skills: parsed.data.skills ?? existingProfile?.skills ?? [],
        domains: parsed.data.domains ?? existingProfile?.domains ?? [],
        projects: parsed.data.projects ?? existingProfile?.projects ?? [],
        stage: parsed.data.builderStage ?? existingProfile?.stage,
        scannedAt: existingProfile?.scannedAt || new Date().toISOString(),
      };

      const nextPreferences = {
        opportunityTypes: parsed.data.opportunityTypes ?? existingPrefs.opportunityTypes,
        builderStage: parsed.data.builderStage ?? existingPrefs.builderStage,
        region: parsed.data.region ?? existingPrefs.region,
      };

      discoveryService.saveProfileAndPreferences(uid, nextProfile, nextPreferences);

      res.status(200).json({
        profile: nextProfile,
        preferences: nextPreferences,
      });
    })
  );

  router.post(
    '/api/settings/profile/rescan',
    requireAuth,
    asyncHandler(async (req: Request, res: Response) => {
      const parsed = RescanProfileRequestSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Invalid profile URL.');
      }

      const uid = req.account!.uid;
      const result = await discoveryService.rescanProfile(uid, parsed.data.profileUrl);
      res.status(200).json(result);
    })
  );

  router.post(
    '/api/settings/monitors',
    requireAuth,
    asyncHandler(async (req: Request, res: Response) => {
      const parsed = CreateMonitorRequestSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(
          400,
          'VALIDATION_ERROR',
          parsed.error.issues[0]?.message || 'Invalid watchlist monitor input.'
        );
      }

      const uid = req.account!.uid;
      const safeUrl = await assertSafeHttpsUrlWithDns(parsed.data.url, {
        checkDns: !config.demoMode,
      });
      const canonicalUrl = discoveryService.canonicalizeWatchlistUrl(safeUrl);

      const existing = await contextClient.listMonitors(uid);
      if (existing.length >= MAX_MONITORS) {
        throw new MonitorLimitError(MAX_MONITORS);
      }

      const parsedUrl = new URL(canonicalUrl);
      const label =
        parsed.data.label && parsed.data.label.trim().length > 0
          ? parsed.data.label.trim()
          : `Watchlist · ${parsedUrl.hostname.replace(/^www\./, '')}`;

      const monitor = await contextClient.createMonitor(uid, {
        label,
        target: canonicalUrl,
        kind: 'custom',
        type: 'page',
        schedule: parsed.data.schedule,
        ...(parsed.data.opportunityId
          ? {
              instructions:
                'Alert on deadline changes, application portal opening or closing, or prize/grant amount updates.',
            }
          : {}),
      });
      const monitors = await contextClient.listMonitors(uid);

      res.status(201).json({ monitor, monitors });
    })
  );

  router.patch(
    '/api/settings/monitors/:id',
    requireAuth,
    asyncHandler(async (req: Request, res: Response) => {
      const parsed = UpdateMonitorRequestSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Active status must be a boolean.');
      }

      const uid = req.account!.uid;
      const monitorId = String(req.params.id);
      const updated = await contextClient.updateMonitor(uid, monitorId, {
        active: parsed.data.active,
      });
      if (!updated) {
        throw new AppError(404, 'NOT_FOUND', 'Monitor not found.');
      }

      res.status(200).json({ monitor: updated });
    })
  );

  router.delete(
    '/api/settings/monitors/:id',
    requireAuth,
    asyncHandler(async (req: Request, res: Response) => {
      const uid = req.account!.uid;
      const existing = await contextClient.listMonitors(uid);
      const target = existing.find((m) => m.id === req.params.id);
      if (!target) {
        throw new AppError(404, 'NOT_FOUND', 'Monitor not found.');
      }
      if (target.kind === 'default') {
        throw new AppError(
          400,
          'CANNOT_DELETE_DEFAULT',
          'Default discovery monitors can be paused, but not deleted.'
        );
      }

      await contextClient.deleteMonitor(uid, target.id);
      const monitors = await contextClient.listMonitors(uid);
      res.status(200).json({ ok: true, monitors });
    })
  );

  return router;
}
