import { Router, type Request, type Response } from 'express';
import {
  FAST_PREP_CREDIT_COST,
  MAX_MONITORS,
  ResumeUploadRequestSchema,
  ULTRA_PREP_CREDIT_COST,
  WorkspaceChatRequestSchema,
  WorkspaceScanRequestSchema,
  type MonitorDTO,
  type OpportunityCardDTO,
  type OpportunityCategory,
  type PrepBriefMode,
  type ResumeUploadResponseDTO,
  type UsageDTO,
  type WorkspaceChatFilterDTO,
  type WorkspaceChatResponseDTO,
  type WorkspaceGraphDTO,
  type WorkspaceScanEventDTO,
  type WorkspaceStateResponseDTO,
} from '../../shared/types.js';
import { createRequireAuthMiddleware } from '../auth/session.js';
import type { ContextDevClient } from '../context/client.js';
import type { OpportunityRow, SidequestDatabase } from '../db/database.js';
import type { BrandService } from '../domain/brandService.js';
import type { DiscoveryService } from '../domain/discoveryService.js';
import type { PrepService } from '../domain/prepService.js';
import {
  buildReadinessAudit,
  toResumeSummary,
  type ResumeService,
} from '../domain/resumeService.js';
import { AppError, asyncHandler, NeedsReconnectError } from '../security/middleware.js';
import {
  buildFundingTimeline,
  buildShareCardDTO,
  buildSuggestedPrompts,
  buildUpgradeNudgeDTO,
  buildWorkspaceGraph,
} from '../services/workspaceGraph.js';

export interface WorkspaceRouterDeps {
  database: SidequestDatabase;
  contextClient: ContextDevClient;
  discoveryService: DiscoveryService;
  prepService: PrepService;
  resumeService: ResumeService;
  brandService: BrandService;
}

const EXPLICIT_SCHEME_URL_RE =
  /(?:https?|file|ftp|javascript|data):\/\/[^\s<>()[\]"',]+|(?:file|javascript):[^\s<>()[\]"',]+/gi;

const BARE_URL_TOKEN_RE =
  /\b(?:(?:localhost|127\.0\.0\.1|169\.254\.\d+\.\d+|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+)(?::\d+)?(?:\/[^\s<>()[\]"',]*)?|(?:www\.)?(?:github\.com|x\.com|twitter\.com|linkedin\.com)\/[^\s<>()[\]"',]+|(?:www\.)?[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:dev|io|ai|app|co|me|so|xyz|org|com|net)\/[^\s<>()[\]"',]*)/gi;

function stripTrailingPunctuation(token: string): string {
  return token.replace(/[.,;!?)]+$/g, '').trim();
}

export function extractCandidateUrlsFromMessage(message: string): string[] {
  const found: string[] = [];
  const seen = new Set<string>();

  const pushToken = (raw: string): void => {
    const cleaned = stripTrailingPunctuation(raw);
    if (!cleaned) return;
    const key = cleaned.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    found.push(cleaned);
  };

  for (const match of message.matchAll(EXPLICIT_SCHEME_URL_RE)) {
    pushToken(match[0]);
  }

  // Remove explicit scheme matches before scanning for bare domains so we don't duplicate
  const withoutExplicit = message.replace(EXPLICIT_SCHEME_URL_RE, ' ');
  for (const match of withoutExplicit.matchAll(BARE_URL_TOKEN_RE)) {
    pushToken(match[0]);
  }

  return found;
}

function parseFilterCriteria(message: string): {
  isFilterLike: boolean;
  categories: OpportunityCategory[];
  maxDaysLeft: number | null;
  rollingOnly: boolean;
  nonDilutiveOnly: boolean;
  resetAll: boolean;
} {
  const lower = message.toLowerCase();
  const categories: OpportunityCategory[] = [];

  if (/\btravel\s+grants?\b|\bconference\s+travel\b|\btravel\s+stipends?\b/.test(lower)) {
    categories.push('travel_grant');
  } else if (/\bgrants?\b/.test(lower)) {
    categories.push('grant');
  }
  if (/\b(dev\s+perks?|perks?|student\s+pack|compute\s+perks?|free\s+tier)\b/.test(lower)) {
    categories.push('dev_perks');
  }
  if (/\b(hackathons?|sprints?)\b/.test(lower)) categories.push('hackathon');
  if (/\b(credits?|cloud|gpu|compute|startup\s+credits?)\b/.test(lower)) {
    categories.push('startup_credits');
  }
  if (/\b(fellowships?|fellows?)\b/.test(lower)) categories.push('fellowship');
  if (/\b(bount(?:y|ies))\b/.test(lower)) categories.push('bounty');

  let maxDaysLeft: number | null = null;
  const daysMatch = /(?:in|within|next|under|<=?)\s*(\d{1,3})\s*(?:days?|d)\b/.exec(lower);
  if (daysMatch) {
    maxDaysLeft = Number(daysMatch[1]);
  } else if (/\b(this\s+week|urgent|closing\s+soon|7\s*d)\b/.test(lower)) {
    maxDaysLeft = 7;
  } else if (/\b(two\s+weeks|14\s*d)\b/.test(lower)) {
    maxDaysLeft = 14;
  } else if (/\b(this\s+month|30\s*d)\b/.test(lower)) {
    maxDaysLeft = 30;
  }

  const rollingOnly = /\brolling\b/.test(lower);
  const nonDilutiveOnly = /\b(non[-\s]?dilutive|equity[-\s]?free|0%\s*equity|no\s+equity)\b/.test(
    lower
  );
  const resetAll = /\b(show\s+all|all\s+opportunities|clear\s+filters?|reset\s+filters?)\b/.test(
    lower
  );

  const hasFilterVerb = /\b(only|filter|show\s+me|show|list|which|closing|under|within)\b/.test(
    lower
  );

  const isFilterLike =
    resetAll ||
    categories.length > 0 ||
    maxDaysLeft !== null ||
    rollingOnly ||
    nonDilutiveOnly ||
    hasFilterVerb;

  return {
    isFilterLike,
    categories,
    maxDaysLeft,
    rollingOnly,
    nonDilutiveOnly,
    resetAll,
  };
}

function computeHighlightedNodeIds(
  graph: WorkspaceGraphDTO,
  matchedOpportunityIds: string[]
): string[] {
  const oppIdSet = new Set(matchedOpportunityIds);
  const highlighted = new Set<string>();

  const matchedOppNodeIds = new Set<string>();
  for (const node of graph.opportunities) {
    if (node.opportunityId && oppIdSet.has(node.opportunityId)) {
      matchedOppNodeIds.add(node.id);
      highlighted.add(node.id);
    }
  }

  const connectedEntityIds = new Set<string>();
  for (const edge of graph.edges) {
    if (matchedOppNodeIds.has(edge.to)) {
      connectedEntityIds.add(edge.from);
      highlighted.add(edge.from);
    }
  }

  for (const edge of graph.edges) {
    if (connectedEntityIds.has(edge.to)) {
      highlighted.add(edge.from);
    }
  }

  return Array.from(highlighted);
}

function resolveTargetOpportunity(
  rows: OpportunityRow[],
  message: string,
  explicitId?: string
): OpportunityRow | null {
  if (explicitId) {
    return rows.find((r) => r.id === explicitId) ?? null;
  }
  const active = rows.filter((r) => r.hidden === 0);
  if (active.length === 0) return null;

  const lower = message.toLowerCase();
  let best: { row: OpportunityRow; score: number } | null = null;

  for (const row of active) {
    const titleLower = row.title.toLowerCase();
    const orgLower = row.organization.toLowerCase();
    let score = 0;
    if (lower.includes(titleLower)) score += 100;
    if (lower.includes(orgLower)) score += 50;

    const words = `${titleLower} ${orgLower}`
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length >= 4);
    for (const w of words) {
      if (lower.includes(w)) score += 10;
    }

    if (score > 0 && (!best || score > best.score)) {
      best = { row, score };
    }
  }

  if (best) return best.row;

  // Fallback to top match by score
  return [...active].sort((a, b) => b.match_score - a.match_score)[0] ?? null;
}

export function createWorkspaceRouter(deps: WorkspaceRouterDeps): Router {
  const { database, contextClient, discoveryService, prepService, resumeService, brandService } =
    deps;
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

  async function buildWorkspaceState(uid: string): Promise<WorkspaceStateResponseDTO> {
    const account = database.getAccount(uid);
    if (!account) {
      throw new AppError(401, 'UNAUTHORIZED', 'Please sign in with Context.dev to continue.');
    }

    const profile = discoveryService.parseProfile(account.profile_json, account.profile_url);
    const preferences = discoveryService.parsePreferences(account.preferences_json);
    const pendingUrls = database.getAccountPendingScanUrls(uid);
    const resumeAudit = database.getResumeAudit(uid);
    const resumeSummary = resumeAudit ? toResumeSummary(resumeAudit) : null;
    const readinessAudit = buildReadinessAudit(profile, resumeAudit);

    const allRows = database.db
      .prepare('SELECT * FROM opportunities WHERE uid = ?')
      .all(uid) as unknown as OpportunityRow[];

    const counts = { forYou: 0, saved: 0, applied: 0, hidden: 0 };
    for (const row of allRows) {
      if (row.hidden === 0) {
        counts.forYou += 1;
        if (row.saved === 1) counts.saved += 1;
      } else {
        counts.hidden += 1;
      }
      if (row.applied === 1) counts.applied += 1;
    }

    const opportunities = discoveryService.getActiveOpportunityCards(uid);
    const graph = buildWorkspaceGraph(profile, opportunities);
    const timeline = buildFundingTimeline(opportunities);
    const messages = database.listWorkspaceMessages(uid);
    const suggestedPrompts = buildSuggestedPrompts(profile, opportunities, timeline);
    const scan = discoveryService.getScanStatus(uid);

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

    const shareCard = buildShareCardDTO(profile, opportunities, readinessAudit, graph);
    const upgradeNudge = buildUpgradeNudgeDTO(usage, monitors);
    const logoLinkEnabled = brandService.isLogoLinkEnabled();

    return {
      account: {
        uid: account.uid,
        userName: account.user_name,
        userEmail: account.user_email,
        orgName: account.org_name,
        onboarded: Boolean(account.onboarded_at),
        needsReconnect,
      },
      profile,
      preferences,
      pendingUrls,
      opportunities,
      counts,
      totalMatchedValueUsd: graph.totalMatchedValueUsd,
      graph,
      timeline,
      messages,
      suggestedPrompts,
      scan,
      monitors,
      maxMonitors: MAX_MONITORS,
      lastSyncedAt: account.last_synced_at
        ? new Date(account.last_synced_at).toISOString()
        : null,
      usage,
      resumeAudit,
      resumeSummary,
      readinessAudit,
      shareCard,
      upgradeNudge,
      logoLinkEnabled,
      logoClientIdConfigured: logoLinkEnabled,
    };
  }

  const handleGetWorkspaceState = asyncHandler(async (req: Request, res: Response) => {
    const state = await buildWorkspaceState(req.account!.uid);
    res.status(200).json(state);
  });

  router.get('/api/workspace', requireAuth, handleGetWorkspaceState);
  router.get('/api/workspace/state', requireAuth, handleGetWorkspaceState);

  /**
   * 1-credit PDF/DOCX resume upload + 0-extra-credit Readiness Audit & Proof-Point Bank.
   * Route-scoped 8mb JSON body limit is mounted in server/app.ts before the global 256kb limit.
   */
  router.post(
    '/api/workspace/resume',
    requireAuth,
    asyncHandler(async (req: Request, res: Response) => {
      const parsed = ResumeUploadRequestSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        throw new AppError(
          400,
          'VALIDATION_ERROR',
          parsed.error.issues[0]?.message || 'Invalid resume upload payload.'
        );
      }

      const account = req.account!;
      const uid = account.uid;
      const existingProfile = discoveryService.parseProfile(
        account.profile_json,
        account.profile_url
      );
      const result = await resumeService.uploadAndAuditResume(
        uid,
        parsed.data,
        existingProfile
      );
      const workspace = await buildWorkspaceState(uid);

      const body: ResumeUploadResponseDTO = {
        resumeAudit: result.resumeAudit,
        resumeSummary: result.resumeSummary,
        readinessAudit: result.readinessAudit,
        workspace,
        usage: workspace.usage,
      };
      res.status(200).json(body);
    })
  );

  router.post(
    '/api/workspace/scan',
    requireAuth,
    asyncHandler(async (req: Request, res: Response) => {
      const parsed = WorkspaceScanRequestSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        throw new AppError(
          400,
          'VALIDATION_ERROR',
          parsed.error.issues[0]?.message || 'Invalid workspace scan input.'
        );
      }

      const uid = req.account!.uid;
      const { scan, scanId } = await discoveryService.startWorkspaceScan(uid, parsed.data);

      if (parsed.data.wait) {
        const state = await buildWorkspaceState(uid);
        res.status(200).json({ status: scan.status, scanId, scan, state });
        return;
      }

      res.status(202).json({ status: 'running', scanId, scan });
    })
  );

  function streamScanEventsToResponse(
    req: Request,
    res: Response,
    uid: string
  ): void {
    res.status(200);
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    if (typeof res.flushHeaders === 'function') {
      res.flushHeaders();
    }

    let closed = false;
    let unsubscribe: (() => void) | null = null;
    const heartbeat = setInterval(() => {
      if (!closed) {
        res.write(': heartbeat\n\n');
      }
    }, 15_000);

    const cleanup = (): void => {
      if (closed) return;
      closed = true;
      clearInterval(heartbeat);
      unsubscribe?.();
      unsubscribe = null;
    };

    const writeEvent = (event: WorkspaceScanEventDTO): void => {
      if (closed) return;
      res.write(`event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`);
      if (event.type === 'scan_complete' || event.type === 'scan_error') {
        cleanup();
        res.end();
      }
    };

    req.on('close', cleanup);

    const buffered = discoveryService.getLastScanEvents(uid);
    const running = discoveryService.isScanRunning(uid);

    if (!running && buffered.length === 0) {
      res.write(': idle\n\n');
      cleanup();
      res.end();
      return;
    }

    unsubscribe = discoveryService.subscribeScanEvents(uid, writeEvent, { replay: true });
  }

  router.get(
    '/api/workspace/scan/stream',
    requireAuth,
    asyncHandler(async (req: Request, res: Response) => {
      const uid = req.account!.uid;
      if (
        req.query.autostart === '1' &&
        !discoveryService.isScanRunning(uid) &&
        database.getAccountPendingScanUrls(uid).length > 0
      ) {
        await discoveryService.startWorkspaceScan(uid, { mode: 'initial', wait: false });
      }
      streamScanEventsToResponse(req, res, uid);
    })
  );

  router.post(
    '/api/workspace/scan/stream',
    requireAuth,
    asyncHandler(async (req: Request, res: Response) => {
      const parsed = WorkspaceScanRequestSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        throw new AppError(
          400,
          'VALIDATION_ERROR',
          parsed.error.issues[0]?.message || 'Invalid workspace scan input.'
        );
      }

      const uid = req.account!.uid;
      // Pre-validate URLs and acquire per-user scan lock BEFORE switching to SSE headers
      // so 400 INVALID_URL / 409 SCAN_IN_PROGRESS return standard JSON errors.
      await discoveryService.startWorkspaceScan(uid, {
        urls: parsed.data.urls,
        mode: parsed.data.mode,
        wait: false,
      });

      streamScanEventsToResponse(req, res, uid);
    })
  );

  router.post(
    '/api/workspace/chat',
    requireAuth,
    asyncHandler(async (req: Request, res: Response) => {
      const parsed = WorkspaceChatRequestSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(
          400,
          'VALIDATION_ERROR',
          parsed.error.issues[0]?.message || 'Please enter a valid message.'
        );
      }

      const account = req.account!;
      const uid = account.uid;
      const { message, opportunityId, confirmPaidAction, mode: requestedMode } = parsed.data;
      const lower = message.toLowerCase();

      // 1. Check for pasted URLs first (with strict SSRF validation BEFORE side effects)
      const extractedUrls = extractCandidateUrlsFromMessage(message);
      if (extractedUrls.length > 0) {
        const validatedUrls = await discoveryService.validateAndDedupProfileUrls(extractedUrls);

        const userMsg = database.appendWorkspaceMessage(uid, {
          role: 'user',
          kind: 'user_urls',
          intent: 'add_links',
          text: message,
          payload: { urls: validatedUrls },
        });

        const { profile, addedOpportunities, filteredExpiredCount, creditsSpent, usage } =
          await discoveryService.addSourcesAndIncrementalScan(uid, validatedUrls);

        const opportunities = discoveryService.getActiveOpportunityCards(uid);
        const graph = buildWorkspaceGraph(profile, opportunities);
        const timeline = buildFundingTimeline(opportunities);
        const suggestedPrompts = buildSuggestedPrompts(profile, opportunities, timeline);

        const startupList =
          profile.startups.length > 0
            ? ` Active ventures in your graph: ${profile.startups.map((s) => s.name).join(', ')}.`
            : '';
        const addedNote =
          addedOpportunities.length > 0
            ? ` Found ${addedOpportunities.length} new verified open opportunit${addedOpportunities.length === 1 ? 'y' : 'ies'}.`
            : ' All top verified matches are already up to date in your workspace.';
        const replyText = `Added ${validatedUrls.length} source${validatedUrls.length === 1 ? '' : 's'} and updated your Builder-to-Opportunity graph.${startupList}${addedNote}`;

        const assistantMsg = database.appendWorkspaceMessage(uid, {
          role: 'assistant',
          kind: 'scan_result',
          intent: 'add_links',
          text: replyText,
          creditsSpent,
          suggestedPrompts,
          payload: {
            urls: validatedUrls,
            addedOpportunityIds: addedOpportunities.map((o) => o.id),
            filteredExpiredCount,
            totalMatchedValueUsd: graph.totalMatchedValueUsd,
          },
        });

        const body: WorkspaceChatResponseDTO = {
          intent: 'add_links',
          userMessage: userMsg,
          assistantMessage: assistantMsg,
          creditsCost: creditsSpent,
          creditsSpent,
          requiresConfirmation: false,
          addedOpportunityIds: addedOpportunities.map((o) => o.id),
          profile,
          opportunities,
          graph,
          timeline,
          suggestedPrompts,
          usage,
        };
        res.status(200).json(body);
        return;
      }

      const profile = discoveryService.parseProfile(account.profile_json, account.profile_url);
      const allRows = database.db
        .prepare('SELECT * FROM opportunities WHERE uid = ?')
        .all(uid) as unknown as OpportunityRow[];

      // 2. Prep Brief intent (Fast 11 cr default; Ultra 100 cr when explicitly requested)
      const asksForPrep =
        Boolean(opportunityId) ||
        /\b(prep|prepare|brief|draft|application\s+outline|apply\s+for|help\s+me\s+apply)\b/i.test(
          message
        );

      if (asksForPrep) {
        const target = resolveTargetOpportunity(allRows, message, opportunityId);
        if (opportunityId && !target) {
          throw new AppError(404, 'NOT_FOUND', 'Opportunity not found.');
        }

        if (target) {
          const prepMode: PrepBriefMode =
            requestedMode ??
            (/\b(ultra|deep\s+research)\b/i.test(message) ? 'ultra' : 'fast');
          const modeCost =
            prepMode === 'ultra' ? ULTRA_PREP_CREDIT_COST : FAST_PREP_CREDIT_COST;
          const modeLabel = prepMode === 'ultra' ? 'Ultra Deep Research Brief' : 'Fast Prep Brief';

          const userMsg = database.appendWorkspaceMessage(uid, {
            role: 'user',
            kind: 'user_prompt',
            intent: 'deep_prep',
            text: message,
            payload: { opportunityId: target.id, mode: prepMode },
          });

          const cachedBrief = prepService.getPersistedBrief(uid, target);
          const cacheSatisfies =
            cachedBrief !== null && (prepMode === 'fast' || cachedBrief.mode === 'ultra');

          if (cachedBrief && cacheSatisfies) {
            const opportunities = discoveryService.getActiveOpportunityCards(uid);
            const graph = buildWorkspaceGraph(profile, opportunities);
            const timeline = buildFundingTimeline(opportunities);
            const suggestedPrompts = buildSuggestedPrompts(profile, opportunities, timeline);
            const usage = await safeGetUsage(uid, account.needs_reconnect);

            const assistantMsg = database.appendWorkspaceMessage(uid, {
              role: 'assistant',
              kind: 'prep_brief',
              intent: 'deep_prep',
              text: `Loaded your saved ${cachedBrief.mode === 'ultra' ? 'Ultra Deep Research Brief' : 'Fast Prep Brief'} for ${target.title} (0 credits, cached).`,
              creditsSpent: 0,
              suggestedPrompts,
              payload: { opportunityId: target.id, cached: true, prepBrief: cachedBrief },
            });

            const body: WorkspaceChatResponseDTO = {
              intent: 'deep_prep',
              userMessage: userMsg,
              assistantMessage: assistantMsg,
              creditsCost: 0,
              creditsSpent: 0,
              requiresConfirmation: false,
              prepBrief: cachedBrief,
              profile,
              opportunities,
              graph,
              timeline,
              suggestedPrompts,
              usage,
            };
            res.status(200).json(body);
            return;
          }

          if (!confirmPaidAction) {
            const usage = await safeGetUsage(uid, account.needs_reconnect);
            const remaining = usage?.creditsRemaining ?? 0;
            const canAfford = remaining >= modeCost;
            const opportunities = discoveryService.getActiveOpportunityCards(uid);
            const graph = buildWorkspaceGraph(profile, opportunities);
            const timeline = buildFundingTimeline(opportunities);
            const suggestedPrompts = buildSuggestedPrompts(profile, opportunities, timeline);

            const confirmText = canAfford
              ? `Generating a tailored ${modeLabel} for ${target.title} (${target.organization}) uses ${modeCost} Context.dev credits (you have ${remaining} remaining). Confirm to run it in this thread.`
              : `A ${modeLabel} for ${target.title} requires ${modeCost} Context.dev credits, and you currently have ${remaining} remaining. Upgrade your Context.dev plan to generate it.`;

            const assistantMsg = database.appendWorkspaceMessage(uid, {
              role: 'assistant',
              kind: 'prep_confirm',
              intent: 'deep_prep',
              text: confirmText,
              creditsSpent: 0,
              suggestedPrompts,
              payload: {
                opportunityId: target.id,
                opportunityTitle: target.title,
                mode: prepMode,
                creditsCost: modeCost,
                canAfford,
              },
            });

            const body: WorkspaceChatResponseDTO = {
              intent: 'deep_prep',
              userMessage: userMsg,
              assistantMessage: assistantMsg,
              creditsCost: modeCost,
              creditsSpent: 0,
              requiresConfirmation: true,
              confirmAction: {
                type: 'deep_prep',
                mode: prepMode,
                opportunityId: target.id,
                opportunityTitle: target.title,
                creditsCost: modeCost,
                canAfford,
              },
              profile,
              opportunities,
              graph,
              timeline,
              suggestedPrompts,
              usage,
            };
            res.status(200).json(body);
            return;
          }

          // Confirmed paid Prep Brief generation (enforces 402 USAGE_EXCEEDED if short)
          const prepResult = await prepService.generateOrGetBrief(uid, target.id, {
            mode: prepMode,
          });
          const opportunities = discoveryService.getActiveOpportunityCards(uid);
          const graph = buildWorkspaceGraph(profile, opportunities);
          const timeline = buildFundingTimeline(opportunities);
          const suggestedPrompts = buildSuggestedPrompts(profile, opportunities, timeline);
          const spent = prepResult.cached ? 0 : modeCost;

          const assistantMsg = database.appendWorkspaceMessage(uid, {
            role: 'assistant',
            kind: 'prep_brief',
            intent: 'deep_prep',
            text: `Your ${modeLabel} for ${target.title} is ready (${spent} credits spent). It is saved to your workspace so revisiting it costs 0 credits.`,
            creditsSpent: spent,
            suggestedPrompts,
            payload: {
              opportunityId: target.id,
              cached: prepResult.cached,
              prepBrief: prepResult.prepBrief,
            },
          });

          const body: WorkspaceChatResponseDTO = {
            intent: 'deep_prep',
            userMessage: userMsg,
            assistantMessage: assistantMsg,
            creditsCost: spent,
            creditsSpent: spent,
            requiresConfirmation: false,
            prepBrief: prepResult.prepBrief,
            profile,
            opportunities,
            graph,
            timeline,
            suggestedPrompts,
            usage: prepResult.usage,
          };
          res.status(200).json(body);
          return;
        }
      }

      // 3. Targeted Discovery intent (bounded <= 5 scrapes + Deadline Gate)
      const asksForDiscovery =
        /\b(find|search\s+for|discover|scout|hunt|look\s+for|scan\s+for)\b/i.test(lower) &&
        !/\b(only|filter|closing\s+in\s+\d+)\b/i.test(lower);

      if (asksForDiscovery) {
        const userMsg = database.appendWorkspaceMessage(uid, {
          role: 'user',
          kind: 'user_prompt',
          intent: 'targeted_discovery',
          text: message,
        });

        const { addedOpportunities, filteredExpiredCount, creditsSpent, usage } =
          await discoveryService.runTargetedDiscovery(uid, message);

        const opportunities = discoveryService.getActiveOpportunityCards(uid);
        const graph = buildWorkspaceGraph(profile, opportunities);
        const timeline = buildFundingTimeline(opportunities);
        const suggestedPrompts = buildSuggestedPrompts(profile, opportunities, timeline);

        const replyText =
          addedOpportunities.length > 0
            ? `Found ${addedOpportunities.length} new verified open call${addedOpportunities.length === 1 ? '' : 's'} (${filteredExpiredCount} expired or closed filtered out): ${addedOpportunities.map((o) => o.title).join(', ')}.`
            : `Checked live sources (${filteredExpiredCount} expired or closed filtered out). Your workspace already includes the top verified matches for this query.`;

        const assistantMsg = database.appendWorkspaceMessage(uid, {
          role: 'assistant',
          kind: 'targeted_discovery',
          intent: 'targeted_discovery',
          text: replyText,
          creditsSpent,
          suggestedPrompts,
          payload: {
            addedOpportunityIds: addedOpportunities.map((o) => o.id),
            filteredExpiredCount,
          },
        });

        const body: WorkspaceChatResponseDTO = {
          intent: 'targeted_discovery',
          userMessage: userMsg,
          assistantMessage: assistantMsg,
          creditsCost: creditsSpent,
          creditsSpent,
          requiresConfirmation: false,
          addedOpportunityIds: addedOpportunities.map((o) => o.id),
          profile,
          opportunities,
          graph,
          timeline,
          suggestedPrompts,
          usage,
        };
        res.status(200).json(body);
        return;
      }

      // 4. Zero-credit Filter intent
      const criteria = parseFilterCriteria(message);
      const opportunities = discoveryService.getActiveOpportunityCards(uid);
      const graph = buildWorkspaceGraph(profile, opportunities);
      const timeline = buildFundingTimeline(opportunities);
      const suggestedPrompts = buildSuggestedPrompts(profile, opportunities, timeline);
      const usage = await safeGetUsage(uid, account.needs_reconnect);

      if (criteria.isFilterLike && opportunities.length > 0) {
        const userMsg = database.appendWorkspaceMessage(uid, {
          role: 'user',
          kind: 'user_prompt',
          intent: 'filter',
          text: message,
        });

        let matched: OpportunityCardDTO[] = [...opportunities];
        if (!criteria.resetAll) {
          if (criteria.categories.length > 0) {
            matched = matched.filter((o) => criteria.categories.includes(o.category));
          }
          if (criteria.rollingOnly) {
            matched = matched.filter((o) => o.isRolling);
          }
          if (criteria.maxDaysLeft !== null) {
            matched = matched.filter(
              (o) => o.daysLeft !== null && o.daysLeft >= 0 && o.daysLeft <= criteria.maxDaysLeft!
            );
          }
          if (criteria.nonDilutiveOnly) {
            matched = matched.filter((o) => {
              const hay = `${o.valueDisplay} ${o.eligibilityPills.join(' ')} ${o.whyItFits}`.toLowerCase();
              return (
                hay.includes('non-dilutive') ||
                hay.includes('0% equity') ||
                hay.includes('no equity') ||
                o.category === 'grant' ||
                o.category === 'startup_credits' ||
                o.category === 'bounty' ||
                o.category === 'dev_perks' ||
                o.category === 'travel_grant'
              );
            });
          }
        }

        const matchedIds = matched.map((o) => o.id);
        const highlightedNodeIds = computeHighlightedNodeIds(graph, matchedIds);
        const sliceValue = matched.reduce((sum, o) => sum + o.valueUsd, 0);

        const filterPayload: WorkspaceChatFilterDTO = {
          ...(criteria.categories.length > 0 ? { categories: criteria.categories } : {}),
          ...(criteria.maxDaysLeft !== null ? { maxDaysLeft: criteria.maxDaysLeft } : {}),
          ...(criteria.rollingOnly ? { rollingOnly: true } : {}),
          ...(criteria.nonDilutiveOnly ? { nonDilutiveOnly: true } : {}),
          matchedOpportunityIds: matchedIds,
          highlightedNodeIds,
        };

        const replyText = criteria.resetAll
          ? `Showing all ${matched.length} verified open opportunities totaling $${sliceValue.toLocaleString('en-US')} (0 credits).`
          : matched.length > 0
            ? `Filtered to ${matched.length} matching open opportunit${matched.length === 1 ? 'y' : 'ies'} totaling $${sliceValue.toLocaleString('en-US')} (0 credits).`
            : 'No current opportunities match all of those filters. Try broadening the deadline window or ask me to search for new calls (0 credits).';

        const assistantMsg = database.appendWorkspaceMessage(uid, {
          role: 'assistant',
          kind: 'filter_result',
          intent: 'filter',
          text: replyText,
          creditsSpent: 0,
          suggestedPrompts,
          payload: { filter: filterPayload },
        });

        const body: WorkspaceChatResponseDTO = {
          intent: 'filter',
          userMessage: userMsg,
          assistantMessage: assistantMsg,
          creditsCost: 0,
          creditsSpent: 0,
          requiresConfirmation: false,
          filter: filterPayload,
          profile,
          opportunities,
          graph,
          timeline,
          suggestedPrompts,
          usage,
        };
        res.status(200).json(body);
        return;
      }

      // 5. Fallback Explain intent (0 credits)
      const userMsg = database.appendWorkspaceMessage(uid, {
        role: 'user',
        kind: 'user_prompt',
        intent: 'explain',
        text: message,
      });

      const explainText =
        opportunities.length > 0
          ? `Your workspace currently tracks ${opportunities.length} verified open opportunities totaling $${graph.totalMatchedValueUsd.toLocaleString('en-US')} across ${graph.totalsByCategory.length} categories (${timeline.urgentCount} closing within 7 days). Paste another link (X, LinkedIn, or startup site), upload a PDF/DOCX resume, filter by category or deadline, or ask me to prep any application.`
          : 'Paste your GitHub, X, LinkedIn, portfolio, or startup URL here and I will extract your projects and match verified open grants, credits, dev perks, hackathons, fellowships, travel grants, and bounties.';

      const assistantMsg = database.appendWorkspaceMessage(uid, {
        role: 'assistant',
        kind: 'assistant_note',
        intent: 'explain',
        text: explainText,
        creditsSpent: 0,
        suggestedPrompts,
      });

      const body: WorkspaceChatResponseDTO = {
        intent: 'explain',
        userMessage: userMsg,
        assistantMessage: assistantMsg,
        creditsCost: 0,
        creditsSpent: 0,
        requiresConfirmation: false,
        profile,
        opportunities,
        graph,
        timeline,
        suggestedPrompts,
        usage,
      };
      res.status(200).json(body);
    })
  );

  return router;
}
