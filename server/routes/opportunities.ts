import { Router, type Request, type Response } from 'express';
import {
  BatchPrepRequestSchema,
  FeedQuerySchema,
  MAX_MONITORS,
  PrepBriefRequestSchema,
  UpdateOpportunityRequestSchema,
  WatchOpportunityRequestSchema,
  type OpportunitiesResponseDTO,
  type OpportunityDetailResponseDTO,
  type UsageDTO,
} from '../../shared/types.js';
import { createRequireAuthMiddleware } from '../auth/session.js';
import type { ContextDevClient } from '../context/client.js';
import type { OpportunityRow, SidequestDatabase } from '../db/database.js';
import type { DiscoveryService } from '../domain/discoveryService.js';
import type { PrepService } from '../domain/prepService.js';
import {
  AppError,
  asyncHandler,
  MonitorLimitError,
  NeedsReconnectError,
} from '../security/middleware.js';

function compareNullableDeadlineAsc(a: OpportunityRow, b: OpportunityRow): number {
  if (a.is_rolling !== b.is_rolling) return a.is_rolling - b.is_rolling;
  if (!a.deadline_iso && !b.deadline_iso) return 0;
  if (!a.deadline_iso) return 1;
  if (!b.deadline_iso) return -1;
  return a.deadline_iso.localeCompare(b.deadline_iso);
}

export function createOpportunitiesRouter(deps: {
  database: SidequestDatabase;
  contextClient: ContextDevClient;
  discoveryService: DiscoveryService;
  prepService: PrepService;
}): Router {
  const { database, contextClient, discoveryService, prepService } = deps;
  const router = Router();
  const requireAuth = createRequireAuthMiddleware(database);

  async function safeGetUsage(uid: string, needsReconnectFlag: number): Promise<UsageDTO | null> {
    if (needsReconnectFlag === 1) return null;
    try {
      return await contextClient.getUsage(uid);
    } catch (err) {
      if (err instanceof NeedsReconnectError) return null;
      return null;
    }
  }

  router.get(
    '/api/opportunities',
    requireAuth,
    asyncHandler(async (req: Request, res: Response) => {
      const queryParsed = FeedQuerySchema.safeParse({
        tab: req.query.tab,
        category: req.query.category,
        sort: req.query.sort,
      });
      if (!queryParsed.success) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Invalid feed query parameters.');
      }

      const { tab, category, sort } = queryParsed.data;
      const account = req.account!;
      const uid = account.uid;

      const allRows = database.db
        .prepare('SELECT * FROM opportunities WHERE uid = ?')
        .all(uid) as unknown as OpportunityRow[];

      const briefRows = database.db
        .prepare('SELECT opportunity_id FROM prep_briefs WHERE uid = ?')
        .all(uid) as unknown as Array<{ opportunity_id: string }>;
      const briefSet = new Set(briefRows.map((b) => b.opportunity_id));

      const counts = {
        forYou: 0,
        saved: 0,
        applied: 0,
        hidden: 0,
      };
      let totalMatchedValueUsd = 0;

      for (const row of allRows) {
        if (row.hidden === 0) {
          counts.forYou += 1;
          totalMatchedValueUsd += row.value_usd;
          if (row.saved === 1) counts.saved += 1;
        } else {
          counts.hidden += 1;
        }
        if (row.applied === 1) {
          counts.applied += 1;
        }
      }

      let filtered = allRows.filter((row) => {
        if (tab === 'for_you') return row.hidden === 0;
        if (tab === 'saved') return row.saved === 1 && row.hidden === 0;
        return row.applied === 1;
      });

      if (category !== 'all') {
        filtered = filtered.filter((row) => row.category === category);
      }

      const effectiveSort =
        tab === 'saved' ? (sort ?? 'closing_soon') : (sort ?? 'best_match');

      filtered.sort((a, b) => {
        if (tab === 'applied') {
          return b.updated_at - a.updated_at;
        }
        if (effectiveSort === 'closing_soon') {
          const dl = compareNullableDeadlineAsc(a, b);
          if (dl !== 0) return dl;
          return b.match_score - a.match_score;
        }
        // best_match
        if (b.match_score !== a.match_score) return b.match_score - a.match_score;
        return compareNullableDeadlineAsc(a, b);
      });

      const items = filtered.map((row) =>
        discoveryService.rowToCardDTO(row, briefSet.has(row.id))
      );

      const usage = await safeGetUsage(uid, account.needs_reconnect);
      const body: OpportunitiesResponseDTO = {
        items,
        counts,
        lastSyncedAt: account.last_synced_at
          ? new Date(account.last_synced_at).toISOString()
          : null,
        totalMatchedValueUsd,
        usage,
      };
      res.status(200).json(body);
    })
  );

  router.post(
    '/api/feed/refresh',
    requireAuth,
    asyncHandler(async (req: Request, res: Response) => {
      const uid = req.account!.uid;
      const result = await discoveryService.refreshFeed(uid);
      res.status(200).json(result);
    })
  );

  /**
   * 1-click Batch Prep for up to 3 opportunities (sequential, respects 2-concurrent limit).
   * Mounted BEFORE /:id so Express never matches "batch-prep" as an opportunity ID.
   */
  router.post(
    '/api/opportunities/batch-prep',
    requireAuth,
    asyncHandler(async (req: Request, res: Response) => {
      const parsed = BatchPrepRequestSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        throw new AppError(
          400,
          'VALIDATION_ERROR',
          parsed.error.issues[0]?.message || 'Invalid batch prep request.'
        );
      }

      const uid = req.account!.uid;
      const result = await prepService.runBatchPrep(uid, parsed.data);
      res.status(200).json(result);
    })
  );

  router.get(
    '/api/opportunities/:id',
    requireAuth,
    asyncHandler(async (req: Request, res: Response) => {
      const account = req.account!;
      const uid = account.uid;
      const oppId = String(req.params.id);
      const opp = database.db
        .prepare('SELECT * FROM opportunities WHERE id = ? AND uid = ?')
        .get(oppId, uid) as unknown as OpportunityRow | undefined;

      if (!opp) {
        throw new AppError(404, 'NOT_FOUND', 'Opportunity not found.');
      }

      const prepBrief = prepService.getPersistedBrief(uid, opp);
      const opportunity = discoveryService.rowToDetailDTO(opp, prepBrief !== null);
      const usage = await safeGetUsage(uid, account.needs_reconnect);

      const body: OpportunityDetailResponseDTO = {
        opportunity,
        prepBrief,
        usage,
      };
      res.status(200).json(body);
    })
  );

  router.patch(
    '/api/opportunities/:id',
    requireAuth,
    asyncHandler(async (req: Request, res: Response) => {
      const parsed = UpdateOpportunityRequestSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(
          400,
          'VALIDATION_ERROR',
          parsed.error.issues[0]?.message || 'Invalid update payload.'
        );
      }

      const uid = req.account!.uid;
      const oppId = String(req.params.id);
      const existing = database.db
        .prepare('SELECT * FROM opportunities WHERE id = ? AND uid = ?')
        .get(oppId, uid) as unknown as OpportunityRow | undefined;

      if (!existing) {
        throw new AppError(404, 'NOT_FOUND', 'Opportunity not found.');
      }

      const nextSaved =
        parsed.data.saved !== undefined ? (parsed.data.saved ? 1 : 0) : existing.saved;
      const nextHidden =
        parsed.data.hidden !== undefined ? (parsed.data.hidden ? 1 : 0) : existing.hidden;
      const nextApplied =
        parsed.data.applied !== undefined
          ? parsed.data.applied
            ? 1
            : 0
          : parsed.data.applicationStatus !== undefined
            ? 1
            : existing.applied;
      const nextStatus = parsed.data.applicationStatus ?? existing.application_status;
      const now = Date.now();

      database.db
        .prepare(
          `UPDATE opportunities
           SET saved = ?, hidden = ?, applied = ?, application_status = ?, updated_at = ?
           WHERE id = ? AND uid = ?`
        )
        .run(nextSaved, nextHidden, nextApplied, nextStatus, now, existing.id, uid);

      const updated = database.db
        .prepare('SELECT * FROM opportunities WHERE id = ? AND uid = ?')
        .get(existing.id, uid) as unknown as OpportunityRow;
      const prepBrief = prepService.getPersistedBrief(uid, updated);

      res.status(200).json({
        opportunity: discoveryService.rowToDetailDTO(updated, prepBrief !== null),
      });
    })
  );

  router.post(
    '/api/opportunities/:id/prep',
    requireAuth,
    asyncHandler(async (req: Request, res: Response) => {
      const parsed = PrepBriefRequestSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Invalid prep brief request.');
      }

      const uid = req.account!.uid;
      const oppId = String(req.params.id);
      const result = await prepService.generateOrGetBrief(uid, oppId, {
        mode: parsed.data.mode,
        regenerate: parsed.data.regenerate,
      });
      res.status(200).json(result);
    })
  );

  /**
   * 1-click "Watch this portal" semantic page monitor (default: weekly, 1 cr/run).
   * Returns 409 MONITOR_LIMIT_REACHED when MAX_MONITORS (8) is reached.
   */
  router.post(
    '/api/opportunities/:id/watch',
    requireAuth,
    asyncHandler(async (req: Request, res: Response) => {
      const parsed = WatchOpportunityRequestSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Invalid watch monitor schedule.');
      }

      const uid = req.account!.uid;
      const oppId = String(req.params.id);
      const opp = database.db
        .prepare('SELECT * FROM opportunities WHERE id = ? AND uid = ?')
        .get(oppId, uid) as unknown as OpportunityRow | undefined;

      if (!opp) {
        throw new AppError(404, 'NOT_FOUND', 'Opportunity not found.');
      }

      const canonicalUrl = discoveryService.canonicalizeWatchlistUrl(opp.official_url);
      const existing = await contextClient.listMonitors(uid);
      const already = existing.find(
        (m) => m.target === canonicalUrl || m.target === opp.official_url
      );
      if (already) {
        res.status(200).json({ monitor: already, monitors: existing, alreadyWatching: true });
        return;
      }

      if (existing.length >= MAX_MONITORS) {
        throw new MonitorLimitError(MAX_MONITORS);
      }

      const monitor = await contextClient.createMonitor(uid, {
        label: `Portal · ${opp.title}`.slice(0, 96),
        target: canonicalUrl,
        kind: 'custom',
        type: 'page',
        schedule: parsed.data.schedule,
        instructions:
          'Alert on deadline changes, application portal opening or closing, or prize/grant amount updates.',
      });
      const monitors = await contextClient.listMonitors(uid);

      res.status(201).json({ monitor, monitors, alreadyWatching: false });
    })
  );

  return router;
}
