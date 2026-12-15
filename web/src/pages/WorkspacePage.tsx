import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  SCAN_STEP_LABELS,
  type ApplicationStatus,
  type DeadlineBucketKey,
  type MonitorDTO,
  type OpportunityCardDTO,
  type OpportunityCategory,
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
import { ReconnectBanner } from '../components/ReconnectBanner';
import { SavedAppliedDrawer } from '../components/SavedAppliedDrawer';
import {
  ScanReasoningTrace,
  type TraceLogLine,
} from '../components/ScanReasoningTrace';
import { WorkspacePromptBar } from '../components/WorkspacePromptBar';
import { WorkspaceThread } from '../components/WorkspaceThread';
import { WorkspaceTopbar } from '../components/WorkspaceTopbar';
import { useSession } from '../context/SessionContext';
import {
  ApiClientError,
  detectSourceKindFromUrl,
  fetchWorkspaceState,
  sendWorkspaceChat,
  SOURCE_KIND_LABELS,
  streamWorkspaceScan,
  updateOpportunity,
} from '../lib/api';
import { CATEGORY_LABELS, formatCompactUsd } from '../lib/format';

const DETECT_URL_RE =
  /(?:https?:\/\/[^\s]+|\b(?:www\.)?(?:github\.com|x\.com|twitter\.com|linkedin\.com)\/[^\s]+|\b[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:dev|io|ai|app|co|me|so|xyz|org|com|net)\/[^\s]*)/i;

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

  // Drawers
  const [savedDrawerOpen, setSavedDrawerOpen] = useState(false);
  const [monitorsDrawerOpen, setMonitorsDrawerOpen] = useState(false);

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
        // Sync full workspace state (counts, monitors, suggestedPrompts) after stream closes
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
    extra?: { opportunityId?: string; confirmPaidAction?: boolean }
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
      toast.fail(
        err instanceof ApiClientError ? err.message : 'Could not complete that request.'
      );
    } finally {
      setSendingChat(false);
      setScanningLinkLabel(null);
    }
  };

  const handlePrepInChat = (opp: OpportunityCardDTO) => {
    void handleSendChat(`Prep my application for ${opp.title}`, {
      opportunityId: opp.id,
      confirmPaidAction: false,
    });
  };

  const handleConfirmDeepPrep = async (
    messageId: string,
    opportunityId: string,
    opportunityTitle: string
  ) => {
    setConfirmingPrepId(opportunityId);
    try {
      await handleSendChat(`Confirm Deep Prep Brief for ${opportunityTitle}`, {
        opportunityId,
        confirmPaidAction: true,
      });
      setDismissedConfirmIds((prev) => new Set(prev).add(messageId));
    } finally {
      setConfirmingPrepId(null);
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

  return (
    <div className="min-h-dvh bg-page text-text-1 flex flex-col">
      <WorkspaceTopbar
        profile={state?.profile ?? null}
        usage={state?.usage ?? null}
        savedCount={state?.counts.saved ?? 0}
        appliedCount={state?.counts.applied ?? 0}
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
                    verified open grants, credits, and fellowships.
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

              {/* 2. Builder & Startups Identity Strip */}
              {state?.profile && (
                <BuilderIdentityStrip
                  profile={state.profile}
                  generationKey={generationKey}
                  selectedNodeId={selectedNodeId}
                  onSelectSourceFilter={handleSelectSourceFilter}
                  onSelectStartupFilter={handleSelectStartupFilter}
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
                  onSelectNode={handleSelectNode}
                  onToggleSave={handleToggleSave}
                  onToggleApplied={handleToggleApplied}
                  onPrepInChat={handlePrepInChat}
                />
              )}

              {/* 5. Editorial Opportunity Grid */}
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
                  onSelectOpportunity={(opp) => handleSelectOpportunityById(opp.id)}
                  onToggleSave={handleToggleSave}
                  onToggleApplied={handleToggleApplied}
                  onHide={handleHide}
                  onPrepInChat={handlePrepInChat}
                />
              )}

              {/* 6. In-Thread Conversational Stream & Deep Prep Briefs */}
              {state && (
                <WorkspaceThread
                  messages={state.messages}
                  liveMessageIds={liveMessageIds}
                  sendingChat={sendingChat}
                  scanningLinkLabel={scanningLinkLabel}
                  confirmingPrepId={confirmingPrepId}
                  dismissedConfirmIds={dismissedConfirmIds}
                  upgradeUrl={state.usage?.upgradeUrl}
                  onConfirmDeepPrep={handleConfirmDeepPrep}
                  onCancelDeepPrep={handleCancelDeepPrep}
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

      {/* Slide-Over Drawers */}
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
        maxMonitors={state?.maxMonitors ?? 6}
        usage={state?.usage ?? null}
        scanning={scanning}
        onMonitorsChange={handleMonitorsChange}
        onRescanAll={() => {
          void runLiveScanStream({ method: 'POST', mode: 'rescan' });
        }}
        onDisconnect={handleDisconnect}
      />
    </div>
  );
}
