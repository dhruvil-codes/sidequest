import { useCallback, useEffect, useState } from 'react';
import { Link, Navigate, useSearchParams } from 'react-router-dom';
import { Bookmark, Icon, Renew, ViewOff } from '@/components/quartz/icon';
import { Alert, AlertDescription } from '@/components/quartz/ui/alert';
import { Badge } from '@/components/quartz/ui/badge';
import { Button } from '@/components/quartz/ui/button';
import {
  Card,
  CardAction,
  CardContent,
  CardFooter,
  CardHeader,
} from '@/components/quartz/ui/card';
import { Chip, ChipGroup } from '@/components/quartz/ui/chip';
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from '@/components/quartz/ui/empty-state';
import {
  SegmentedControl,
  SegmentedControlItem,
} from '@/components/quartz/ui/segmented-control';
import { NativeSelect, NativeSelectOption } from '@/components/quartz/ui/select';
import { Skeleton } from '@/components/quartz/ui/skeleton';
import { Status } from '@/components/quartz/ui/status';
import { toast } from '@/components/quartz/ui/toast';
import {
  APPLICATION_STATUSES,
  OPPORTUNITY_CATEGORIES,
  type ApplicationStatus,
  type OpportunitiesResponseDTO,
  type OpportunityCardDTO,
  type OpportunityCategory,
} from '../../../shared/types';
import { AppNavbar, type FeedTabKey } from '../components/AppNavbar';
import { OrgLogoBadge } from '../components/OrgLogoBadge';
import { useSession } from '../context/SessionContext';
import {
  ApiClientError,
  fetchOpportunities,
  refreshFeed,
  updateOpportunity,
} from '../lib/api';
import { CATEGORY_KIND } from '../lib/categoryKind';
import {
  APPLICATION_STATUS_LABELS,
  CATEGORY_LABELS,
  CATEGORY_PLURAL_LABELS,
  formatDeadlineSummary,
  formatRelativeTime,
} from '../lib/format';

type CategoryFilter = 'all' | OpportunityCategory;
type SortKey = 'best_match' | 'closing_soon';

function parseTabParam(raw: string | null): FeedTabKey {
  if (raw === 'saved' || raw === 'applied') return raw;
  return 'for_you';
}

export function FeedPage() {
  const { loading, authenticated, account, setUsage, markNeedsReconnect } = useSession();
  const [searchParams, setSearchParams] = useSearchParams();

  const activeTab = parseTabParam(searchParams.get('tab'));
  const [category, setCategory] = useState<CategoryFilter>('all');
  const [sortOverride, setSortOverride] = useState<Partial<Record<FeedTabKey, SortKey>>>({});

  const activeSort: SortKey =
    sortOverride[activeTab] ?? (activeTab === 'saved' ? 'closing_soon' : 'best_match');

  const [data, setData] = useState<OpportunitiesResponseDTO | null>(null);
  const [fetching, setFetching] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadFeed = useCallback(
    async (opts?: { silent?: boolean }) => {
      if (!opts?.silent) setFetching(true);
      setErrorMsg(null);
      try {
        const res = await fetchOpportunities({
          tab: activeTab,
          category: activeTab === 'applied' ? 'all' : category,
          sort: activeTab === 'applied' ? undefined : activeSort,
        });
        setData(res);
        if (res.usage) {
          setUsage(res.usage);
        }
      } catch (err) {
        if (err instanceof ApiClientError && err.needsReconnect) {
          markNeedsReconnect();
        }
        setErrorMsg(err instanceof Error ? err.message : 'Could not load your feed.');
      } finally {
        setFetching(false);
      }
    },
    [activeTab, category, activeSort, setUsage, markNeedsReconnect]
  );

  useEffect(() => {
    if (!authenticated || !account?.onboarded) return;
    void loadFeed();
  }, [authenticated, account?.onboarded, loadFeed]);

  if (loading) {
    return (
      <div className="flex min-h-dvh items-center justify-center">
        <Status status="running">Loading feed</Status>
      </div>
    );
  }

  if (!authenticated) {
    return <Navigate to="/" replace />;
  }

  if (!account?.onboarded) {
    return <Navigate to="/setup" replace />;
  }

  const handleSelectTab = (nextTab: FeedTabKey) => {
    const next = new URLSearchParams(searchParams);
    next.set('tab', nextTab);
    setSearchParams(next, { replace: false });
  };

  const handleSetSort = (nextSort: SortKey) => {
    setSortOverride((prev) => ({ ...prev, [activeTab]: nextSort }));
  };

  const handleRefresh = async () => {
    if (refreshing) return;
    setRefreshing(true);
    setErrorMsg(null);
    try {
      const result = await refreshFeed();
      setUsage(result.usage);
      await loadFeed({ silent: true });

      const parts: string[] = [];
      if (result.addedCount > 0) {
        parts.push(`${result.addedCount} new ${result.addedCount === 1 ? 'match' : 'matches'}`);
      }
      if (result.updatedCount > 0) {
        parts.push(`${result.updatedCount} updated`);
      }
      toast.success(
        parts.length > 0 ? `Feed refreshed: ${parts.join(', ')}` : 'Feed is up to date'
      );
    } catch (err) {
      if (err instanceof ApiClientError && err.needsReconnect) {
        markNeedsReconnect();
      }
      setErrorMsg(err instanceof Error ? err.message : 'Unable to refresh feed right now.');
    } finally {
      setRefreshing(false);
    }
  };

  const handleToggleSave = async (item: OpportunityCardDTO) => {
    const nextSaved = !item.saved;
    setData((prev) => {
      if (!prev) return prev;
      const nextItems =
        activeTab === 'saved' && !nextSaved
          ? prev.items.filter((i) => i.id !== item.id)
          : prev.items.map((i) => (i.id === item.id ? { ...i, saved: nextSaved } : i));
      return {
        ...prev,
        items: nextItems,
        counts: {
          ...prev.counts,
          saved: Math.max(0, prev.counts.saved + (nextSaved ? 1 : -1)),
        },
      };
    });

    try {
      await updateOpportunity(item.id, { saved: nextSaved });
      toast(nextSaved ? 'Saved to your shortlist' : 'Removed from Saved');
    } catch (err) {
      void loadFeed({ silent: true });
      setErrorMsg(err instanceof Error ? err.message : 'Could not update saved state.');
    }
  };

  const handleHide = async (item: OpportunityCardDTO) => {
    setData((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        items: prev.items.filter((i) => i.id !== item.id),
        counts: {
          ...prev.counts,
          forYou: Math.max(0, prev.counts.forYou - 1),
          saved: item.saved ? Math.max(0, prev.counts.saved - 1) : prev.counts.saved,
          hidden: prev.counts.hidden + 1,
        },
      };
    });

    try {
      await updateOpportunity(item.id, { hidden: true });
      const toastId = toast(`Hidden "${item.title}"`, {
        action: {
          label: 'Undo',
          onClick: () => {
            toast.dismiss(toastId);
            void updateOpportunity(item.id, { hidden: false })
              .then(() => loadFeed({ silent: true }))
              .catch(() => loadFeed({ silent: true }));
          },
        },
      });
    } catch {
      void loadFeed({ silent: true });
    }
  };

  const handleStatusChange = async (item: OpportunityCardDTO, nextStatus: ApplicationStatus) => {
    setData((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        items: prev.items.map((i) =>
          i.id === item.id ? { ...i, applicationStatus: nextStatus } : i
        ),
      };
    });

    try {
      await updateOpportunity(item.id, { applied: true, applicationStatus: nextStatus });
      toast.success(`Status updated to ${APPLICATION_STATUS_LABELS[nextStatus]}`);
    } catch {
      void loadFeed({ silent: true });
    }
  };

  const items = data?.items ?? [];
  const counts = data?.counts ?? { forYou: 0, saved: 0, applied: 0, hidden: 0 };

  const headingPrimary =
    activeTab === 'for_you'
      ? "Today's feed,"
      : activeTab === 'saved'
        ? 'Saved shortlist,'
        : 'Applied tracker,';

  const headingSecondary =
    activeTab === 'for_you'
      ? `${counts.forYou} verified ${counts.forYou === 1 ? 'opportunity' : 'opportunities'}`
      : activeTab === 'saved'
        ? `${counts.saved} ${counts.saved === 1 ? 'deadline' : 'deadlines'} tracked`
        : `${counts.applied} active ${counts.applied === 1 ? 'application' : 'applications'}`;

  return (
    <div className="min-h-dvh text-text-1">
      <AppNavbar activeTab={activeTab} counts={counts} onSelectTab={handleSelectTab} />

      <main className="mx-auto max-w-(--container) px-(--gutter-sm) py-8 sm:px-(--gutter) sm:py-10">
        {/* Header Row */}
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div className="space-y-1.5">
            <h1 className="type-heading-lg text-text-1">
              {headingPrimary}{' '}
              <span className="text-text-3 data">{headingSecondary}</span>
            </h1>
            <Status status="ok">
              Last synced {formatRelativeTime(data?.lastSyncedAt)}
            </Status>
          </div>

          <div className="shrink-0">
            <Button
              variant="secondary"
              size="sm"
              pending={refreshing}
              pendingLabel="Refreshing"
              disabled={Boolean(account?.needsReconnect)}
              onClick={handleRefresh}
              data-testid="refresh-feed-btn"
            >
              <Icon icon={Renew} size={16} />
              <span>Refresh feed</span>
            </Button>
          </div>
        </div>

        {/* Category Filter & Sort Toolbar */}
        {activeTab !== 'applied' && (
          <div className="mt-6 flex flex-col justify-between gap-3 border-y border-hair py-3 lg:flex-row lg:items-center">
            <ChipGroup role="group" aria-label="Filter by category">
              <Chip
                pressed={category === 'all'}
                onPressedChange={() => setCategory('all')}
              >
                All
              </Chip>
              {OPPORTUNITY_CATEGORIES.map((cat) => (
                <Chip
                  key={cat}
                  kind={CATEGORY_KIND[cat]}
                  pressed={category === cat}
                  onPressedChange={() => setCategory(cat)}
                >
                  {CATEGORY_PLURAL_LABELS[cat]}
                </Chip>
              ))}
            </ChipGroup>

            <SegmentedControl
              size="sm"
              value={activeSort}
              onValueChange={(value) => handleSetSort(value as SortKey)}
              aria-label="Sort opportunities"
              className="self-start lg:self-auto"
            >
              <SegmentedControlItem value="best_match">Best Match</SegmentedControlItem>
              <SegmentedControlItem value="closing_soon">Closing Soon</SegmentedControlItem>
            </SegmentedControl>
          </div>
        )}

        {errorMsg && (
          <div className="mt-6">
            <Alert status="fail">
              <AlertDescription>{errorMsg}</AlertDescription>
            </Alert>
          </div>
        )}

        {fetching && !data ? (
          <div className="mt-6 grid grid-cols-1 gap-5 md:grid-cols-2">
            {[0, 1, 2, 3].map((idx) => (
              <Skeleton key={idx} className="h-56 w-full" />
            ))}
          </div>
        ) : items.length === 0 ? (
          <div className="mt-8">
            <Empty data-testid="feed-empty-state">
              <EmptyHeader>
                <EmptyTitle>
                  {activeTab === 'saved'
                    ? 'No saved opportunities yet'
                    : activeTab === 'applied'
                      ? 'No applications tracked yet'
                      : category !== 'all'
                        ? `No open ${CATEGORY_PLURAL_LABELS[category].toLowerCase()} right now`
                        : 'No verified opportunities in your feed'}
                </EmptyTitle>
                <EmptyDescription>
                  {activeTab === 'saved'
                    ? 'Bookmark promising grants, credits, or hackathons from For You to track their closing dates here.'
                    : activeTab === 'applied'
                      ? 'Open any opportunity brief and click Mark as Applied to track your status from drafting to won.'
                      : category !== 'all'
                        ? 'Try viewing all categories or refresh your feed to check for new open programs.'
                        : 'Run a live refresh to scan for newly opened grants, startup credits, and hackathons.'}
                </EmptyDescription>
              </EmptyHeader>
              <EmptyContent>
                {category !== 'all' && activeTab !== 'applied' && (
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => setCategory('all')}
                  >
                    Reset filters
                  </Button>
                )}
                {activeTab !== 'for_you' ? (
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={() => handleSelectTab('for_you')}
                  >
                    Browse For You
                  </Button>
                ) : (
                  <Button
                    variant="primary"
                    size="sm"
                    pending={refreshing}
                    onClick={handleRefresh}
                  >
                    Refresh feed
                  </Button>
                )}
              </EmptyContent>
            </Empty>
          </div>
        ) : activeTab === 'applied' ? (
          <div key={activeTab} data-motion="reveal" className="mt-6">
            <Card data-testid="applied-list">
              {items.map((item) => {
                const deadline = formatDeadlineSummary(item);
                return (
                  <article
                    key={item.id}
                    data-testid="applied-row"
                    className="rule-row flex flex-col justify-between gap-4 px-5 py-4 sm:flex-row sm:items-center"
                  >
                    <div className="flex min-w-0 items-start gap-3">
                      <OrgLogoBadge brand={item.brand} organization={item.organization} />
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="type-body-sm text-text-2">{item.organization}</span>
                          <Badge
                            kind={CATEGORY_KIND[item.category]}
                            label={CATEGORY_LABELS[item.category]}
                          />
                          <Badge status={deadline.tone === 'amber' ? 'warn' : undefined}>
                            <span className="data">{deadline.text}</span>
                          </Badge>
                        </div>
                        <h2 className="mt-1 truncate type-heading-xs text-text-1">{item.title}</h2>
                      </div>
                    </div>

                    <div className="flex shrink-0 flex-wrap items-center gap-2 sm:flex-nowrap">
                      <NativeSelect
                        id={`status-${item.id}`}
                        size="sm"
                        value={item.applicationStatus}
                        onChange={(e) =>
                          void handleStatusChange(item, e.target.value as ApplicationStatus)
                        }
                        aria-label={`Application status for ${item.title}`}
                      >
                        {APPLICATION_STATUSES.map((st) => (
                          <NativeSelectOption key={st} value={st}>
                            {APPLICATION_STATUS_LABELS[st]}
                          </NativeSelectOption>
                        ))}
                      </NativeSelect>

                      <Button
                        variant="secondary"
                        size="sm"
                        nativeButton={false}
                      role="link"
                        render={<Link to={`/opportunity/${encodeURIComponent(item.id)}`} />}
                      >
                        Open brief
                      </Button>
                    </div>
                  </article>
                );
              })}
            </Card>
          </div>
        ) : (
          <div
            key={`${activeTab}-${category}-${activeSort}`}
            data-motion="reveal"
            data-testid="opportunity-grid"
            className="mt-6 grid grid-cols-1 gap-5 md:grid-cols-2"
          >
            {items.map((item) => {
              const deadline = formatDeadlineSummary(item);
              return (
                <Card
                  key={item.id}
                  render={<article data-testid="opportunity-card" />}
                  className="justify-between"
                >
                  <div>
                    <CardHeader>
                      <div className="flex min-w-0 items-center gap-2.5">
                        <OrgLogoBadge
                          brand={item.brand}
                          organization={item.organization}
                          size="sm"
                        />
                        <span className="truncate type-body-sm text-text-2">
                          {item.organization}
                        </span>
                      </div>
                      <CardAction>
                        {item.hasUpdate && <Badge kind="run" label="Updated" />}
                        <Badge
                          kind={CATEGORY_KIND[item.category]}
                          label={CATEGORY_LABELS[item.category]}
                        />
                      </CardAction>
                    </CardHeader>

                    <CardContent className="gap-3">
                      <h2 className="line-clamp-2 type-heading-sm text-text-1">
                        <Link
                          to={`/opportunity/${encodeURIComponent(item.id)}`}
                          className="underline-offset-4 hover:underline"
                        >
                          {item.title}
                        </Link>
                      </h2>

                      <div className="flex flex-wrap items-center justify-between gap-2 border-y border-hair py-2.5">
                        <span className="type-label text-text-1 data">{item.valueDisplay}</span>
                        <Badge status={deadline.tone === 'amber' ? 'warn' : undefined}>
                          <span className="data">{deadline.text}</span>
                        </Badge>
                      </div>

                      <p className="line-clamp-1 type-body-sm text-text-2">{item.whyItFits}</p>

                      <div className="flex flex-wrap gap-1.5">
                        {item.eligibilityPills.slice(0, 3).map((pill) => (
                          <Badge key={pill} size="sm">
                            {pill}
                          </Badge>
                        ))}
                      </div>
                    </CardContent>
                  </div>

                  <CardFooter className="justify-between">
                    <Button
                      variant="ghost"
                      size="sm"
                      nativeButton={false}
                      role="link"
                      render={<Link to={`/opportunity/${encodeURIComponent(item.id)}`} />}
                    >
                      Open brief
                    </Button>

                    <div className="flex items-center gap-1.5">
                      <Button
                        variant="secondary"
                        size="sm"
                        pressed={item.saved}
                        onClick={() => void handleToggleSave(item)}
                      >
                        <Icon icon={Bookmark} size={16} />
                        <span>{item.saved ? 'Saved' : 'Save'}</span>
                      </Button>

                      <Button
                        variant="ghost"
                        size="sm"
                        aria-label={`Hide ${item.title}`}
                        onClick={() => void handleHide(item)}
                      >
                        <Icon icon={ViewOff} size={16} />
                        <span>Hide</span>
                      </Button>
                    </div>
                  </CardFooter>
                </Card>
              );
            })}
          </div>
        )}
      </main>
    </div>
  );
}
