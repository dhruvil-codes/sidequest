import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  FAST_PREP_CREDIT_COST,
  LOW_CREDIT_WARNING_THRESHOLD,
  MAX_MONITORS,
  SCAN_STEP_LABELS,
  ULTRA_PREP_CREDIT_COST,
  type ApplicationStatus,
  type BatchPrepResponseDTO,
  type DeadlineBucketKey,
  type MonitorDTO,
  type OpportunityCardDTO,
  type OpportunityCategory,
  type PrepBriefMode,
  type WorkspaceChatFilterDTO,
  type WorkspaceGraphNodeDTO,
  type WorkspaceScanEventDTO,
  type WorkspaceStateResponseDTO,
} from '../../../shared/types';
import { Alert, AlertDescription, AlertTitle } from '@/components/quartz/ui/alert';
import { ChipButton, ChipGroup } from '@/components/quartz/ui/chip';
import { toast } from '@/components/quartz/ui/toast';
import { BuilderIdentityStrip } from '../components/BuilderIdentityStrip';
import { BuilderOpportunityGraph } from '../components/BuilderOpportunityGraph';
import { FundingTimelineSvg } from '../components/FundingTimelineSvg';
import { MonitorsAccountDrawer } from '../components/MonitorsAccountDrawer';
import {
  OpportunityGrid,
  type ActiveFilterBadge,
} from '../components/OpportunityGrid';
import { ReadinessAuditCard } from '../components/ReadinessAuditCard';
import { ReconnectBanner } from '../components/ReconnectBanner';
import { SavedAppliedDrawer } from '../components/SavedAppliedDrawer';
import {
  ScanReasoningTrace,
  type TraceLogLine,
} from '../components/ScanReasoningTrace';
import { ShareCardModal } from '../components/ShareCardModal';
import { UpgradeContextCard } from '../components/UpgradeContextCard';
import { WorkspacePromptBar } from '../components/WorkspacePromptBar';
import { WorkspaceThread } from '../components/WorkspaceThread';
import { WorkspaceTopbar } from '../components/WorkspaceTopbar';
import { useSession } from '../context/SessionContext';
import {
  ApiClientError,
  batchPrepOpportunities,
  detectSourceKindFromUrl,
  fetchMe,
  fetchWorkspaceState,
  prepOpportunity,
  sendWorkspaceChat,
  SOURCE_KIND_LABELS,
  streamWorkspaceScan,
  updateOpportunity,
  uploadWorkspaceResume,
  watchOpportunity,
} from '../lib/api';
import { CATEGORY_LABELS, formatCompactUsd } from '../lib/format';

const DETECT_URL_RE =
  /(?:https?:\/\/[^\s]+|\b(?:www\.)?(?:github\.com|x\.com|twitter\.com|linkedin\.com)\/[^\s]+|\b[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:dev|io|ai|app|co|me|so|xyz|org|com|net)\/[^\s]*)/i;

const FOCUS_REFRESH_DEBOUNCE_MS = 5_000;

function normalizeUrlForMatch(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    const pathname = parsed.pathname.replace(/\/+$/, '') || '/';
    return `${parsed.origin.toLowerCase()}${pathname}`;
  } catch {
    return rawUrl.trim().toLowerCase().replace(/\/+$/, '');
  }
}

interface UpgradeNoticeState {
  reason: 'low_credits' | 'usage_exceeded' | 'monitor_limit';
  requiredCredits?: number;
}

export function WorkspacePage() {
  const { authenticated, loading: sessionLoading, setUsage, disconnect, markNeedsReconnect } =
    useSession();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const [state, setState] = useState<WorkspaceStateResponseDTO | null>(null);
  const [loading, setLoading] = useState(true);
  const [pageError, setPageError] = useState<string | null>(null);

  // Live SSE scan state
  const [scanning, setScanning] = useState(false);
  const [activeStepLabel, setActiveStepLabel] = useState<string>(SCAN_STEP_LABELS[1]);
  const [traceLines, setTraceLines] = useState<TraceLogLine[]>([]);
  const [scanError, setScanError] = useState<string | null>(null);
  const [generationKey, setGenerationKey] = useState<string>('');
  const scanAbortRef = useRef<AbortController | null>(null);
  const autoScanStartedRef = useRef(false);

  // Drawers & Modals
  const [savedDrawerOpen, setSavedDrawerOpen] = useState(false);
  const [monitorsDrawerOpen, setMonitorsDrawerOpen] = useState(false);
  const [shareModalOpen, setShareModalOpen] = useState(false);

  // Resume upload state
  const [uploadingResume, setUploadingResume] = useState(false);
  const [resumeError, setResumeError] = useState<string | null>(null);
  const resumeFileInputRef = useRef<HTMLInputElement>(null);

  // Portal watching, batch prep, Ultra upgrade, and ethical upgrade card state
  const [watchingOppId, setWatchingOppId] = useState<string | null>(null);
  const [watchedOppIds, setWatchedOppIds] = useState<Set<string>>(() => new Set());
  const [batchPrepping, setBatchPrepping] = useState(false);
  const [upgradingPrepId, setUpgradingPrepId] = useState<string | null>(null);
  const [upgradeNotice, setUpgradeNotice] = useState<UpgradeNoticeState | null>(null);
  const [lowCreditCardDismissed, setLowCreditCardDismissed] = useState(false);
  const lastFocusRefreshRef = useRef<number>(0);

  // Cross-filter state
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [activeCategory, setActiveCategory] = useState<OpportunityCategory | null>(null);
  const [activeBucket, setActiveBucket] = useState<DeadlineBucketKey | null>(null);
  const [chatFilter, setChatFilter] = useState<WorkspaceChatFilterDTO | null>(null);
  const [sort, setSort] = useState<'best_match' | 'closing_soon'>('best_match');

  // Chat state
  const [sendingChat, setSendingChat] = useState(false);
  const [scanningLinkLabel, setScanningLinkLabel] = useState<string | null>(null);
  const [confirmingPrepId, setConfirmingPrepId] = useState<string | null>(null);
  const [confirmingPrepMode, setConfirmingPrepMode] = useState<PrepBriefMode | null>(null);
  const [dismissedConfirmIds, setDismissedConfirmIds] = useState<Set<string>>(() => new Set());
  const [liveMessageIds, setLiveMessageIds] = useState<Set<string>>(() => new Set());
  const threadEndRef = useRef<HTMLDivElement>(null);

  const applyWorkspaceState = useCallback(
    (next: WorkspaceStateResponseDTO, bumpGeneration = false) => {
      setState(next);
      setUsage(next.usage);
      if (next.account.needsReconnect) {
        markNeedsReconnect();
      }
      if (bumpGeneration && next.opportunities.length > 0) {
        setGenerationKey((prev) => prev || `loaded-${next.lastSyncedAt ?? next.opportunities.length}`);
      }
    },
    [markNeedsReconnect, setUsage]
  );

  const loadWorkspace = useCallback(
    async (bumpGeneration = false): Promise<WorkspaceStateResponseDTO | null> => {
      try {
        const ws = await fetchWorkspaceState();
        applyWorkspaceState(ws, bumpGeneration);
        setPageError(null);
        return ws;
      } catch (err) {
        if (err instanceof ApiClientError && err.status === 401) {
          navigate('/', { replace: true });
          return null;
        }
        setPageError(
          err instanceof ApiClientError ? err.message : 'Could not load your Sidequest workspace.'
        );
        return null;
      } finally {
        setLoading(false);
      }
    },
    [applyWorkspaceState, navigate]
  );

  // Refresh credit balance when returning from Context.dev Billing (debounced 5s)
  const refreshCreditBalance = useCallback(
    async (force = false) => {
      if (!authenticated) return;
      const now = Date.now();
      if (!force && now - lastFocusRefreshRef.current < FOCUS_REFRESH_DEBOUNCE_MS) {
        return;
      }
      lastFocusRefreshRef.current = now;
      try {
        const me = await fetchMe();
        if (me.usage) {
          setUsage(me.usage);
          setState((prev) => (prev ? { ...prev, usage: me.usage } : prev));
          if (me.usage.creditsRemaining >= LOW_CREDIT_WARNING_THRESHOLD) {
            setUpgradeNotice((prev) =>
              prev && prev.reason !== 'monitor_limit' ? null : prev
            );
          }
          if (force) {
            toast.success(
              `Balance refreshed: ${me.usage.creditsRemaining.toLocaleString('en-US')} credits remaining`
            );
          }
        }
      } catch {
        // Silent background focus refresh
      }
    },
    [authenticated, setUsage]
  );

  useEffect(() => {
    if (!authenticated) return;
    const handleFocus = () => {
      void refreshCreditBalance(false);
    };
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        void refreshCreditBalance(false);
      }
    };
    window.addEventListener('focus', handleFocus);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.removeEventListener('focus', handleFocus);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [authenticated, refreshCreditBalance]);

  const runLiveScanStream = useCallback(
    async (options: {
      method?: 'GET' | 'POST';
      autostart?: boolean;
      mode?: 'initial' | 'add_sources' | 'rescan';
      urls?: string[];
    }) => {
      scanAbortRef.current?.abort();
      const controller = new AbortController();
      scanAbortRef.current = controller;

      setScanning(true);
      setScanError(null);
      setTraceLines([]);
      setActiveStepLabel(SCAN_STEP_LABELS[1]);

      const handleEvent = (event: WorkspaceScanEventDTO) => {
        if (event.type === 'scan_started') {
          setTraceLines((prev) => [
            ...prev,
            {
              id: `start-${event.timestamp}`,
              step: 1,
              text: `Started ${event.mode} scan across ${event.urls.length} source${event.urls.length === 1 ? '' : 's'}`,
              timestamp: event.timestamp,
            },
          ]);
          return;
        }

        if (event.type === 'step_update') {
          if (event.state === 'active') {
            setActiveStepLabel(event.label);
          }
          setState((prev) => {
            if (!prev) return prev;
            return {
              ...prev,
              scan: {
                ...prev.scan,
                status: 'running',
                step: event.step,
                steps: prev.scan.steps.map((s) =>
                  s.step === event.step ? { ...s, state: event.state, label: event.label } : s
                ),
              },
            };
          });
          const lineText = event.traceLine || event.detail;
          if (lineText) {
            setTraceLines((prev) => [
              ...prev,
              {
                id: `${event.step}-${event.state}-${prev.length}-${event.timestamp}`,
                step: event.step,
                text: lineText,
                timestamp: event.timestamp,
              },
            ]);
          }
          return;
        }

        if (event.type === 'profile_ready') {
          setState((prev) => (prev ? { ...prev, profile: event.profile } : prev));
          return;
        }

        if (event.type === 'opportunities_ready') {
          setState((prev) =>
            prev
              ? {
                  ...prev,
                  opportunities: event.opportunities,
                  totalMatchedValueUsd: event.totalMatchedValueUsd,
                  scan: {
                    ...prev.scan,
                    resultCount: event.opportunities.length,
                    filteredExpiredCount: event.filteredExpiredCount,
                  },
                }
              : prev
          );
          return;
        }

        if (event.type === 'graph_ready') {
          setState((prev) =>
            prev ? { ...prev, graph: event.graph, timeline: event.timeline } : prev
          );
          setGenerationKey(`scan-${event.timestamp}`);
          return;
        }

        if (event.type === 'scan_complete') {
          setScanning(false);
          if (event.usage) setUsage(event.usage);
          setState((prev) => {
            if (!prev) return prev;
            const nextMessages =
              event.message && !prev.messages.some((m) => m.id === event.message!.id)
                ? [...prev.messages, event.message]
                : prev.messages;
            return {
              ...prev,
              scan: event.scan,
              totalMatchedValueUsd: event.totalMatchedValueUsd,
              usage: event.usage ?? prev.usage,
              messages: nextMessages,
            };
          });
          if (event.message) {
            setLiveMessageIds((prev) => new Set(prev).add(event.message!.id));
          }
          setGenerationKey((prev) => prev || `complete-${event.timestamp}`);
          return;
        }

        if (event.type === 'scan_error') {
          setScanning(false);
          setScanError(event.message);
        }
      };

      try {
        await streamWorkspaceScan({
          method: options.method ?? 'GET',
          autostart: options.autostart,
          body:
            options.method === 'POST'
              ? { mode: options.mode ?? 'rescan', urls: options.urls }
              : undefined,
          signal: controller.signal,
          onEvent: handleEvent,
        });
        await loadWorkspace(true);
      } catch (err) {
        if (controller.signal.aborted) return;
        setScanning(false);
        if (err instanceof ApiClientError && err.code === 'SCAN_IN_PROGRESS') {
          return;
        }
        setScanError(
          err instanceof ApiClientError ? err.message : 'Live scan stream interrupted.'
        );
      } finally {
        if (scanAbortRef.current === controller) {
          setScanning(false);
        }
      }
    },
    [loadWorkspace, setUsage]
  );

  // Initial load + handle ?autostart=1, ?drawer=..., ?focus=...
  useEffect(() => {
    if (sessionLoading) return;
    if (!authenticated) {
      navigate('/', { replace: true });
      return;
    }

    const drawerParam = searchParams.get('drawer');
    if (drawerParam === 'saved') setSavedDrawerOpen(true);
    if (drawerParam === 'monitors') setMonitorsDrawerOpen(true);

    const focusParam = searchParams.get('focus');
    const shouldAutostart = searchParams.get('autostart') === '1';

    void (async () => {
      const ws = await loadWorkspace(!shouldAutostart);
      if (!ws) return;

      if (focusParam) {
        const oppNode = ws.graph.opportunities.find((n) => n.opportunityId === focusParam);
        if (oppNode) {
          setSelectedNodeId(oppNode.id);
        }
      }

      const needsAutoScan =
        !autoScanStartedRef.current &&
        (shouldAutostart || ws.pendingUrls.length > 0 || ws.scan.status === 'running');

      if (needsAutoScan) {
        autoScanStartedRef.current = true;
        if (shouldAutostart) {
          const nextParams = new URLSearchParams(searchParams);
          nextParams.delete('autostart');
          setSearchParams(nextParams, { replace: true });
        }
        await runLiveScanStream({
          method: 'GET',
          autostart: shouldAutostart || ws.pendingUrls.length > 0,
        });
      }
    })();

    return () => {
      scanAbortRef.current?.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authenticated, sessionLoading]);

  // Compute opportunity IDs linked to a selected graph node (source, entity, or opportunity)
  const graphFilteredOpportunityIds = useMemo<Set<string> | null>(() => {
    if (!state || !selectedNodeId) return null;
    const node = state.graph.nodes.find((n) => n.id === selectedNodeId);
    if (!node) return null;

    if (node.column === 'opportunity' && node.opportunityId) {
      return new Set([node.opportunityId]);
    }

    const connectedOppNodeIds = new Set<string>();
    const queue = [node.id];
    const visited = new Set<string>([node.id]);

    while (queue.length > 0) {
      const curr = queue.shift()!;
      for (const edge of state.graph.edges) {
        if (edge.from === curr && !visited.has(edge.to)) {
          visited.add(edge.to);
          const target = state.graph.nodes.find((n) => n.id === edge.to);
          if (target?.column === 'opportunity' && target.opportunityId) {
            connectedOppNodeIds.add(target.opportunityId);
          } else {
            queue.push(edge.to);
          }
        }
      }
    }

    return connectedOppNodeIds;
  }, [state, selectedNodeId]);

  const bucketFilteredIds = useMemo<Set<string> | null>(() => {
    if (!state || !activeBucket) return null;
    const bucket = state.timeline.buckets.find((b) => b.key === activeBucket);
    return bucket ? new Set(bucket.opportunityIds) : null;
  }, [state, activeBucket]);

  const filteredOpportunities = useMemo(() => {
    if (!state) return [];
    let list = state.opportunities.filter((o) => !o.hidden);

    if (graphFilteredOpportunityIds) {
      list = list.filter((o) => graphFilteredOpportunityIds.has(o.id));
    }
    if (activeCategory) {
      list = list.filter((o) => o.category === activeCategory);
    }
    if (bucketFilteredIds) {
      list = list.filter((o) => bucketFilteredIds.has(o.id));
    }
    if (chatFilter) {
      const allowed = new Set(chatFilter.matchedOpportunityIds);
      list = list.filter((o) => allowed.has(o.id));
    }

    const sorted = [...list];
    if (sort === 'closing_soon') {
      sorted.sort((a, b) => {
        const aDays = a.isRolling || a.daysLeft === null ? 9999 : a.daysLeft;
        const bDays = b.isRolling || b.daysLeft === null ? 9999 : b.daysLeft;
        return aDays - bDays || b.matchScore - a.matchScore;
      });
    } else {
      sorted.sort((a, b) => b.matchScore - a.matchScore || b.valueUsd - a.valueUsd);
    }

    return sorted;
  }, [state, graphFilteredOpportunityIds, activeCategory, bucketFilteredIds, chatFilter, sort]);

  const activeFilters = useMemo<ActiveFilterBadge[]>(() => {
    const badges: ActiveFilterBadge[] = [];
    if (selectedNodeId && state) {
      const node = state.graph.nodes.find((n) => n.id === selectedNodeId);
      if (node) {
        badges.push({
          key: `node-${node.id}`,
          label: `Graph: ${node.label}`,
          onClear: () => setSelectedNodeId(null),
        });
      }
    }
    if (activeCategory) {
      badges.push({
        key: `cat-${activeCategory}`,
        label: CATEGORY_LABELS[activeCategory],
        onClear: () => setActiveCategory(null),
      });
    }
    if (activeBucket && state) {
      const b = state.timeline.buckets.find((bucket) => bucket.key === activeBucket);
      badges.push({
        key: `bucket-${activeBucket}`,
        label: `Deadline: ${b?.label ?? activeBucket}`,
        onClear: () => setActiveBucket(null),
      });
    }
    if (chatFilter) {
      badges.push({
        key: 'chat-filter',
        label: `Chat filter (${chatFilter.matchedOpportunityIds.length})`,
        onClear: () => setChatFilter(null),
      });
    }
    return badges;
  }, [selectedNodeId, activeCategory, activeBucket, chatFilter, state]);

  const clearAllFilters = () => {
    setSelectedNodeId(null);
    setActiveCategory(null);
    setActiveBucket(null);
    setChatFilter(null);
  };

  // Watched portal URLs derived from active Context.dev monitors
  const watchedTargets = useMemo(() => {
    const set = new Set<string>();
    for (const m of state?.monitors ?? []) {
      if (m.target) set.add(normalizeUrlForMatch(m.target));
    }
    return set;
  }, [state?.monitors]);

  const isOpportunityWatched = useCallback(
    (opp: OpportunityCardDTO) => {
      if (watchedOppIds.has(opp.id)) return true;
      return watchedTargets.has(normalizeUrlForMatch(opp.officialUrl));
    },
    [watchedOppIds, watchedTargets]
  );

  // 1-credit PDF/DOCX resume upload
  const handleUploadResume = async (payload: {
    fileName: string;
    contentBase64: string;
    extension: 'pdf' | 'docx';
  }) => {
    setUploadingResume(true);
    setResumeError(null);
    try {
      const res = await uploadWorkspaceResume(payload);
      applyWorkspaceState(res.workspace, true);
      if (res.usage) {
        setUsage(res.usage);
      }
      const creditsUsed = res.resumeAudit.parseCreditsUsed;
      const creditNote =
        creditsUsed === 0
          ? '0 credits (demo)'
          : `${creditsUsed} credit${creditsUsed === 1 ? '' : 's'}`;
      toast.success(
        `Resume audited (${res.readinessAudit.readinessScore}/100 Readiness Score, ${creditNote})`
      );
    } catch (err) {
      if (err instanceof ApiClientError && (err.status === 402 || err.code === 'USAGE_EXCEEDED')) {
        setUpgradeNotice({ reason: 'usage_exceeded', requiredCredits: 1 });
        setLowCreditCardDismissed(false);
        return;
      }
      const message =
        err instanceof ApiClientError
          ? err.message
          : 'Could not parse that resume file. Upload a valid PDF or DOCX.';
      setResumeError(message);
    } finally {
      setUploadingResume(false);
    }
  };

  // 1-click Watch this portal
  const handleWatchOpportunity = async (opp: OpportunityCardDTO) => {
    if (watchingOppId) return;
    setWatchingOppId(opp.id);
    try {
      const res = await watchOpportunity(opp.id, { schedule: 'weekly' });
      setState((prev) => (prev ? { ...prev, monitors: res.monitors } : prev));
      setWatchedOppIds((prev) => new Set(prev).add(opp.id));
      toast.success(
        res.alreadyWatching
          ? `Already watching ${opp.title}`
          : `Watching ${opp.title} weekly (1 cr/run)`
      );
    } catch (err) {
      if (
        err instanceof ApiClientError &&
        (err.status === 409 || err.code === 'MONITOR_LIMIT_REACHED')
      ) {
        setUpgradeNotice({ reason: 'monitor_limit' });
        setLowCreditCardDismissed(false);
      } else {
        toast.fail(err instanceof ApiClientError ? err.message : 'Could not watch this portal.');
      }
    } finally {
      setWatchingOppId(null);
    }
  };

  // Batch Fast Prep for Top 3
  const handleBatchPrepTop3 = async (
    opportunityIds: string[]
  ): Promise<BatchPrepResponseDTO | null> => {
    setBatchPrepping(true);
    try {
      const res = await batchPrepOpportunities({ opportunityIds, mode: 'fast' });
      if (res.usage) {
        setUsage(res.usage);
      }
      const hadShortfall = res.results.some((r) => r.status === 'insufficient_credits');
      if (hadShortfall) {
        setUpgradeNotice({ reason: 'usage_exceeded', requiredCredits: FAST_PREP_CREDIT_COST });
        setLowCreditCardDismissed(false);
      }
      await loadWorkspace(false);
      toast.success(
        `Batch Fast Prep finished (${res.totalCreditsSpent} credits spent)`
      );
      return res;
    } catch (err) {
      if (err instanceof ApiClientError && (err.status === 402 || err.code === 'USAGE_EXCEEDED')) {
        setUpgradeNotice({
          reason: 'usage_exceeded',
          requiredCredits: opportunityIds.length * FAST_PREP_CREDIT_COST,
        });
        setLowCreditCardDismissed(false);
      } else {
        toast.fail(
          err instanceof ApiClientError ? err.message : 'Batch Fast Prep could not be completed.'
        );
      }
      return null;
    } finally {
      setBatchPrepping(false);
    }
  };

  // Opportunity mutations
  const mutateOpp = async (
    opp: OpportunityCardDTO,
    patch: { saved?: boolean; applied?: boolean; hidden?: boolean; applicationStatus?: ApplicationStatus }
  ) => {
    try {
      const res = await updateOpportunity(opp.id, patch);
      setState((prev) => {
        if (!prev) return prev;
        const updatedList = prev.opportunities.map((item) =>
          item.id === opp.id
            ? {
                ...item,
                saved: res.opportunity.saved,
                applied: res.opportunity.applied,
                hidden: res.opportunity.hidden,
                applicationStatus: res.opportunity.applicationStatus,
              }
            : item
        );
        const visible = updatedList.filter((o) => !o.hidden);
        return {
          ...prev,
          opportunities: updatedList,
          counts: {
            forYou: visible.length,
            saved: visible.filter((o) => o.saved).length,
            applied: updatedList.filter((o) => o.applied).length,
            hidden: updatedList.filter((o) => o.hidden).length,
          },
        };
      });
    } catch (err) {
      toast.fail(err instanceof ApiClientError ? err.message : 'Could not update opportunity.');
    }
  };

  const handleToggleSave = async (opp: OpportunityCardDTO) => {
    await mutateOpp(opp, { saved: !opp.saved });
  };

  const handleToggleApplied = async (opp: OpportunityCardDTO) => {
    await mutateOpp(opp, { applied: !opp.applied });
  };

  const handleUpdateStatus = async (opp: OpportunityCardDTO, status: ApplicationStatus) => {
    await mutateOpp(opp, { applicationStatus: status });
  };

  const handleHide = async (opp: OpportunityCardDTO) => {
    await mutateOpp(opp, { hidden: true });
    if (selectedNodeId && state) {
      const selNode = state.graph.nodes.find((n) => n.id === selectedNodeId);
      if (selNode?.opportunityId === opp.id) {
        setSelectedNodeId(null);
      }
    }
    toast(`Hidden "${opp.title}"`, {
      action: {
        label: 'Undo',
        onClick: () => {
          void mutateOpp(opp, { hidden: false });
        },
      },
    });
  };

  // Conversational chat submit
  const handleSendChat = async (
    message: string,
    extra?: { opportunityId?: string; confirmPaidAction?: boolean; mode?: PrepBriefMode }
  ) => {
    setSendingChat(true);
    const urlMatch = DETECT_URL_RE.exec(message);
    if (urlMatch) {
      const kind = detectSourceKindFromUrl(urlMatch[0]);
      setScanningLinkLabel(SOURCE_KIND_LABELS[kind]);
    }

    try {
      const response = await sendWorkspaceChat({
        message,
        opportunityId: extra?.opportunityId,
        confirmPaidAction: Boolean(extra?.confirmPaidAction),
        ...(extra?.mode ? { mode: extra.mode } : {}),
      });

      setLiveMessageIds((prev) => new Set(prev).add(response.assistantMessage.id));
      setState((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          profile: response.profile ?? prev.profile,
          opportunities: response.opportunities,
          graph: response.graph,
          timeline: response.timeline,
          suggestedPrompts: response.suggestedPrompts,
          totalMatchedValueUsd: response.graph.totalMatchedValueUsd,
          usage: response.usage ?? prev.usage,
          messages: [...prev.messages, response.userMessage, response.assistantMessage],
        };
      });

      if (response.usage) setUsage(response.usage);

      if (response.intent === 'filter') {
        setSelectedNodeId(null);
        setActiveCategory(null);
        setActiveBucket(null);
        if (response.filter) {
          const isFullReset =
            response.filter.matchedOpportunityIds.length === response.opportunities.length &&
            !response.filter.categories?.length &&
            !response.filter.maxDaysLeft &&
            !response.filter.rollingOnly;
          setChatFilter(isFullReset ? null : response.filter);
        } else {
          setChatFilter(null);
        }
      } else if (response.intent === 'add_links') {
        setGenerationKey(`add-links-${response.assistantMessage.id}`);
      }

      window.requestAnimationFrame(() => {
        threadEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
      });
    } catch (err) {
      if (err instanceof ApiClientError && (err.status === 402 || err.code === 'USAGE_EXCEEDED')) {
        setUpgradeNotice({
          reason: 'usage_exceeded',
          requiredCredits:
            extra?.mode === 'ultra' ? ULTRA_PREP_CREDIT_COST : FAST_PREP_CREDIT_COST,
        });
        setLowCreditCardDismissed(false);
      } else {
        toast.fail(
          err instanceof ApiClientError ? err.message : 'Could not complete that request.'
        );
      }
    } finally {
      setSendingChat(false);
      setScanningLinkLabel(null);
    }
  };

  const handlePrepInChat = (opp: OpportunityCardDTO) => {
    void handleSendChat(`Prep my application for ${opp.title}`, {
      opportunityId: opp.id,
      confirmPaidAction: false,
      mode: 'fast',
    });
  };

  const handleConfirmDeepPrep = async (
    messageId: string,
    opportunityId: string,
    opportunityTitle: string,
    mode: PrepBriefMode
  ) => {
    setConfirmingPrepId(opportunityId);
    setConfirmingPrepMode(mode);
    const label = mode === 'ultra' ? 'Ultra Deep Research Brief' : 'Fast Prep Brief';
    try {
      await handleSendChat(`Confirm ${label} for ${opportunityTitle}`, {
        opportunityId,
        confirmPaidAction: true,
        mode,
      });
      setDismissedConfirmIds((prev) => new Set(prev).add(messageId));
    } finally {
      setConfirmingPrepId(null);
      setConfirmingPrepMode(null);
    }
  };

  // Upgrade an existing in-thread Fast Prep Brief to Ultra Deep Research (100 cr) in place
  const handleUpgradeBriefToUltra = async (opportunityId: string) => {
    if (upgradingPrepId) return;
    setUpgradingPrepId(opportunityId);
    try {
      const res = await prepOpportunity(opportunityId, { mode: 'ultra', regenerate: true });
      setUsage(res.usage);
      setState((prev) => {
        if (!prev) return prev;
        const updatedMessages = prev.messages.map((msg) => {
          if (msg.kind === 'prep_brief' && msg.payload?.opportunityId === opportunityId) {
            return {
              ...msg,
              text: `Upgraded to an Ultra Deep Research Brief (${ULTRA_PREP_CREDIT_COST} credits spent). Saved permanently in your workspace.`,
              creditsSpent: res.cached ? 0 : ULTRA_PREP_CREDIT_COST,
              payload: {
                ...msg.payload,
                cached: res.cached,
                prepBrief: res.prepBrief,
              },
            };
          }
          return msg;
        });
        return {
          ...prev,
          usage: res.usage,
          opportunities: prev.opportunities.map((o) =>
            o.id === opportunityId ? { ...o, hasPrepBrief: true } : o
          ),
          messages: updatedMessages,
        };
      });
      toast.success('Upgraded to Ultra Deep Research Brief');
    } catch (err) {
      if (err instanceof ApiClientError && (err.status === 402 || err.code === 'USAGE_EXCEEDED')) {
        setUpgradeNotice({ reason: 'usage_exceeded', requiredCredits: ULTRA_PREP_CREDIT_COST });
        setLowCreditCardDismissed(false);
      } else {
        toast.fail(
          err instanceof ApiClientError
            ? err.message
            : 'Could not upgrade brief to Ultra Deep Research.'
        );
      }
    } finally {
      setUpgradingPrepId(null);
    }
  };

  const handleCancelDeepPrep = (messageId: string) => {
    setDismissedConfirmIds((prev) => new Set(prev).add(messageId));
  };

  const handleSelectNode = (node: WorkspaceGraphNodeDTO | null) => {
    setSelectedNodeId(node ? node.id : null);
  };

  const handleSelectOpportunityById = (opportunityId: string) => {
    if (!state) return;
    const node = state.graph.opportunities.find((n) => n.opportunityId === opportunityId);
    if (node) {
      setSelectedNodeId(node.id);
    }
  };

  const handleSelectSourceFilter = (sourceUrl: string) => {
    if (!state) return;
    const node = state.graph.sources.find((n) => n.url === sourceUrl);
    if (node) {
      setSelectedNodeId((prev) => (prev === node.id ? null : node.id));
    }
  };

  const handleSelectStartupFilter = (startupName: string) => {
    if (!state) return;
    const node = state.graph.entities.find(
      (n) => n.label.toLowerCase() === startupName.toLowerCase()
    );
    if (node) {
      setSelectedNodeId((prev) => (prev === node.id ? null : node.id));
    }
  };

  const handleMonitorsChange = (nextMonitors: MonitorDTO[]) => {
    setState((prev) => (prev ? { ...prev, monitors: nextMonitors } : prev));
  };

  const handleDisconnect = async () => {
    await disconnect();
    navigate('/', { replace: true });
  };

  const selectedOpportunityId = useMemo(() => {
    if (!state || !selectedNodeId) return null;
    const node = state.graph.nodes.find((n) => n.id === selectedNodeId);
    return node?.opportunityId ?? null;
  }, [state, selectedNodeId]);

  const hasContent = Boolean(state && (state.profile || state.opportunities.length > 0));
  const isLowCredits = Boolean(
    state?.usage && state.usage.creditsRemaining < LOW_CREDIT_WARNING_THRESHOLD
  );
  const activeUpgradeCard: UpgradeNoticeState | null =
    upgradeNotice ?? (isLowCredits && !lowCreditCardDismissed ? { reason: 'low_credits' } : null);

  return (
    <div className="min-h-dvh bg-page text-text-1 flex flex-col">
      <WorkspaceTopbar
        profile={state?.profile ?? null}
        usage={state?.usage ?? null}
        savedCount={state?.counts.saved ?? 0}
        appliedCount={state?.counts.applied ?? 0}
        canShare={Boolean(state && state.opportunities.length > 0)}
        onOpenShareCard={() => setShareModalOpen(true)}
        onOpenSaved={() => setSavedDrawerOpen(true)}
        onOpenMonitors={() => setMonitorsDrawerOpen(true)}
      />

      <ReconnectBanner show={Boolean(state?.account.needsReconnect)} />

      <main className="flex-1">
        <div className="mx-auto max-w-6xl lg:border-x lg:border-hair min-h-full px-4 py-6 sm:px-8 space-y-6">
          {pageError && (
            <Alert status="fail">
              <AlertTitle>Workspace error</AlertTitle>
              <AlertDescription>{pageError}</AlertDescription>
            </Alert>
          )}

          {/* Ethical, contextual UpgradeContextCard on low credits, 402, or 409 monitor limit */}
          {activeUpgradeCard && (
            <UpgradeContextCard
              reason={activeUpgradeCard.reason}
              usage={state?.usage ?? null}
              activeMonitors={state?.monitors.length ?? 0}
              maxMonitors={state?.maxMonitors ?? MAX_MONITORS}
              requiredCredits={activeUpgradeCard.requiredCredits}
              onRefreshBalance={() => {
                void refreshCreditBalance(true);
              }}
              onDismiss={() => {
                setUpgradeNotice(null);
                if (activeUpgradeCard.reason === 'low_credits') {
                  setLowCreditCardDismissed(true);
                }
              }}
            />
          )}

          {loading ? (
            <div className="space-y-4 py-4" data-testid="workspace-loading">
              <div className="h-14 rounded-frame bg-well border border-hair" />
              <div className="h-64 rounded-frame bg-well border border-hair" />
            </div>
          ) : (
            <>
              {/* 1. Live SSE Reasoning Trace */}
              {state && (
                <ScanReasoningTrace
                  scanning={scanning}
                  scanStatus={state.scan}
                  activeLabel={activeStepLabel}
                  traceLines={traceLines}
                  resultCount={state.opportunities.filter((o) => !o.hidden).length}
                  filteredExpiredCount={state.scan.filteredExpiredCount}
                  totalMatchedValueLabel={
                    state.totalMatchedValueUsd > 0
                      ? formatCompactUsd(state.totalMatchedValueUsd)
                      : ''
                  }
                  errorMessage={scanError}
                />
              )}

              {/* Empty state when user signed in directly without pasting a URL yet */}
              {!scanning && !hasContent && (
                <section
                  className="frame rounded-frame bg-page p-6 sm:p-10 space-y-4"
                  data-testid="workspace-empty-prompt"
                >
                  <h1 className="type-heading text-text-1">
                    Paste your first link to build your opportunity graph
                  </h1>
                  <p className="type-body text-text-2 max-w-2xl">
                    Drop a public GitHub, X, LinkedIn, portfolio, or startup URL into the bar
                    below. Sidequest will extract your ventures and stack via Context.dev and map
                    verified open grants, credits, compute perks, travel grants, and fellowships.
                  </p>
                  <ChipGroup>
                    <ChipButton
                      size="sm"
                      onClick={() => {
                        void runLiveScanStream({
                          method: 'POST',
                          mode: 'initial',
                          urls: ['https://github.com/maya-chen'],
                        });
                      }}
                    >
                      Scan github.com/maya-chen
                    </ChipButton>
                    <ChipButton
                      size="sm"
                      onClick={() => {
                        void runLiveScanStream({
                          method: 'POST',
                          mode: 'initial',
                          urls: [
                            'https://github.com/maya-chen',
                            'https://x.com/mayabuilds',
                          ],
                        });
                      }}
                    >
                      Scan GitHub + X profile
                    </ChipButton>
                  </ChipGroup>
                </section>
              )}

              {/* 2. Builder & Startups Identity Strip + 1-Credit PDF/DOCX Resume Upload */}
              {state?.profile && (
                <BuilderIdentityStrip
                  profile={state.profile}
                  resumeSummary={state.resumeSummary}
                  uploadingResume={uploadingResume}
                  resumeError={resumeError}
                  fileInputRef={resumeFileInputRef}
                  generationKey={generationKey}
                  selectedNodeId={selectedNodeId}
                  onSelectSourceFilter={handleSelectSourceFilter}
                  onSelectStartupFilter={handleSelectStartupFilter}
                  onUploadResume={handleUploadResume}
                  onClearResumeError={() => setResumeError(null)}
                />
              )}

              {/* 2b. 0-Credit Application Readiness Audit & Reusable Proof-Point Bank */}
              {state?.readinessAudit && hasContent && (
                <ReadinessAuditCard
                  readinessAudit={state.readinessAudit}
                  resumeSummary={state.resumeSummary}
                  uploadingResume={uploadingResume}
                  onTriggerResumeUpload={() => resumeFileInputRef.current?.click()}
                />
              )}

              {/* 3. Funding & 30-Day Deadline Timeline SVG Strip */}
              {state && state.timeline.openCount > 0 && (
                <FundingTimelineSvg
                  timeline={state.timeline}
                  activeCategory={activeCategory}
                  activeBucket={activeBucket}
                  onSelectCategory={setActiveCategory}
                  onSelectBucket={setActiveBucket}
                  onSelectOpportunity={handleSelectOpportunityById}
                />
              )}

              {/* 4. Centerpiece Interactive 3-Column Constellation SVG Graph + Inline Node Action Dock */}
              {state && state.graph.nodes.length > 0 && (
                <BuilderOpportunityGraph
                  graph={state.graph}
                  opportunities={state.opportunities}
                  generationKey={generationKey}
                  selectedNodeId={selectedNodeId}
                  chatHighlightedNodeIds={chatFilter?.highlightedNodeIds ?? []}
                  isWatched={isOpportunityWatched}
                  watchingOppId={watchingOppId}
                  onWatchOpportunity={handleWatchOpportunity}
                  onSelectNode={handleSelectNode}
                  onToggleSave={handleToggleSave}
                  onToggleApplied={handleToggleApplied}
                  onPrepInChat={handlePrepInChat}
                />
              )}

              {/* 5. Editorial Opportunity Grid with Prep Top 3 Batch Prep & 1-Click Watch Portal */}
              {state && state.opportunities.length > 0 && (
                <OpportunityGrid
                  opportunities={filteredOpportunities}
                  totalCount={state.opportunities.filter((o) => !o.hidden).length}
                  generationKey={generationKey}
                  sort={sort}
                  onSortChange={setSort}
                  activeFilters={activeFilters}
                  onClearAllFilters={clearAllFilters}
                  selectedOpportunityId={selectedOpportunityId}
                  isWatched={isOpportunityWatched}
                  watchingOppId={watchingOppId}
                  onWatchOpportunity={handleWatchOpportunity}
                  batchPrepping={batchPrepping}
                  onBatchPrepTop3={handleBatchPrepTop3}
                  onSelectOpportunity={(opp) => handleSelectOpportunityById(opp.id)}
                  onToggleSave={handleToggleSave}
                  onToggleApplied={handleToggleApplied}
                  onHide={handleHide}
                  onPrepInChat={handlePrepInChat}
                />
              )}

              {/* 6. In-Thread Conversational Stream & Fast/Ultra Prep Briefs */}
              {state && (
                <WorkspaceThread
                  messages={state.messages}
                  liveMessageIds={liveMessageIds}
                  sendingChat={sendingChat}
                  scanningLinkLabel={scanningLinkLabel}
                  confirmingPrepId={confirmingPrepId}
                  confirmingPrepMode={confirmingPrepMode}
                  upgradingPrepId={upgradingPrepId}
                  dismissedConfirmIds={dismissedConfirmIds}
                  usage={state.usage}
                  onConfirmDeepPrep={handleConfirmDeepPrep}
                  onUpgradeBriefToUltra={handleUpgradeBriefToUltra}
                  onCancelDeepPrep={handleCancelDeepPrep}
                  onRefreshBalance={() => {
                    void refreshCreditBalance(true);
                  }}
                />
              )}

              <div ref={threadEndRef} className="h-2" />
            </>
          )}
        </div>
      </main>

      {/* 7. Persistent Bottom Conversational Prompt Bar */}
      <WorkspacePromptBar
        suggestedPrompts={
          state?.suggestedPrompts ?? [
            'Add my X or LinkedIn profile',
            'Only non-dilutive grants closing in 30 days',
            'Find GPU and cloud credits for my startup',
          ]
        }
        disabled={loading || scanning}
        sending={sendingChat}
        onSend={(msg) => handleSendChat(msg)}
      />

      {/* Slide-Over Drawers & Share Card Modal */}
      <SavedAppliedDrawer
        open={savedDrawerOpen}
        onOpenChange={setSavedDrawerOpen}
        opportunities={state?.opportunities ?? []}
        onToggleSave={handleToggleSave}
        onToggleApplied={handleToggleApplied}
        onUpdateStatus={handleUpdateStatus}
        onPrepInChat={handlePrepInChat}
      />

      <MonitorsAccountDrawer
        open={monitorsDrawerOpen}
        onOpenChange={setMonitorsDrawerOpen}
        account={state?.account ?? null}
        profile={state?.profile ?? null}
        monitors={state?.monitors ?? []}
        maxMonitors={state?.maxMonitors ?? MAX_MONITORS}
        usage={state?.usage ?? null}
        scanning={scanning}
        onMonitorsChange={handleMonitorsChange}
        onRescanAll={() => {
          void runLiveScanStream({ method: 'POST', mode: 'rescan' });
        }}
        onRefreshBalance={() => {
          void refreshCreditBalance(true);
        }}
        onDisconnect={handleDisconnect}
      />

      {state?.shareCard && (
        <ShareCardModal
          open={shareModalOpen}
          onOpenChange={setShareModalOpen}
          shareCard={state.shareCard}
        />
      )}
    </div>
  );
}
