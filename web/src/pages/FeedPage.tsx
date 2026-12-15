import {
  ArrowRight,
  Bookmark,
  EyeOff,
  Loader2,
  RefreshCw,
  SlidersHorizontal,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link, Navigate, useSearchParams } from 'react-router-dom';
import {
  APPLICATION_STATUSES,
  OPPORTUNITY_CATEGORIES,
  type ApplicationStatus,
  type OpportunitiesResponseDTO,
  type OpportunityCardDTO,
  type OpportunityCategory,
} from '../../../shared/types';
import { AppNavbar, type FeedTabKey } from '../components/AppNavbar';
import { CategoryPill, SemanticPill } from '../components/CategoryPill';
import { OrgLogoBadge } from '../components/OrgLogoBadge';
import { useToast } from '../components/UndoToast';
import { useSession } from '../context/SessionContext';
import {
  ApiClientError,
  fetchOpportunities,
  refreshFeed,
  updateOpportunity,
} from '../lib/api';
import {
  APPLICATION_STATUS_LABELS,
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
  const { showToast } = useToast();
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
      <div className="flex min-h-screen items-center justify-center bg-white">
        <Loader2 className="h-5 w-5 animate-spin text-[#1D85FF]" />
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
      showToast({
        message: parts.length > 0 ? `Feed refreshed: ${parts.join(', ')}` : 'Feed is up to date',
      });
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
    // Optimistic update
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
      showToast({ message: nextSaved ? 'Saved to your shortlist' : 'Removed from Saved' });
    } catch (err) {
      void loadFeed({ silent: true });
      setErrorMsg(err instanceof Error ? err.message : 'Could not update saved state.');
    }
  };

  const handleHide = async (item: OpportunityCardDTO) => {
    // Immediately dismiss from current list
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
      showToast({
        message: `Hidden "${item.title}"`,
        actionLabel: 'Undo',
        onAction: async () => {
          try {
            await updateOpportunity(item.id, { hidden: false });
            await loadFeed({ silent: true });
          } catch {
            await loadFeed({ silent: true });
          }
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
      showToast({ message: `Status updated to ${APPLICATION_STATUS_LABELS[nextStatus]}` });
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
    <div className="min-h-screen bg-white text-[#111315]">
      <AppNavbar
        activeTab={activeTab}
        counts={counts}
        onSelectTab={handleSelectTab}
      />

      <main className="mx-auto max-w-[1080px] px-4 py-8 sm:px-6 sm:py-10">
        {/* Compact Header Row */}
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <h1 className="text-2xl font-medium leading-[1.15] tracking-[-0.03em] text-[#111315] sm:text-[32px]">
              {headingPrimary}{' '}
              <span className="text-[#9499A3] tabular-nums">{headingSecondary}</span>
            </h1>
            <div className="mt-2 flex items-center gap-2 text-[12.5px] text-[#6B7280] tabular-nums">
              <span className="h-2 w-2 rounded-full bg-[#15803D]" aria-hidden="true" />
              <span>Last synced {formatRelativeTime(data?.lastSyncedAt)}</span>
            </div>
          </div>

          <div className="shrink-0">
            <button
              type="button"
              onClick={handleRefresh}
              disabled={refreshing || Boolean(account?.needsReconnect)}
              data-testid="refresh-feed-btn"
              className="inline-flex items-center gap-2 rounded-[10px] border border-[#EAECEF] bg-white px-4 py-2 text-[13px] font-medium text-[#111315] transition-colors hover:border-[#D5D9E0] hover:bg-[#F7F8FA] disabled:cursor-not-allowed disabled:opacity-55 cursor-pointer sq-focus"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin text-[#1D85FF]' : 'text-[#6B7280]'}`} />
              <span>{refreshing ? 'Refreshing...' : 'Refresh feed'}</span>
            </button>
          </div>
        </div>

        {/* Category filter & sort row on For You and Saved */}
        {activeTab !== 'applied' && (
          <div className="mt-6 flex flex-col justify-between gap-3 border-y border-[#EAECEF] py-3.5 lg:flex-row lg:items-center">
            <div
              role="group"
              aria-label="Filter by category"
              className="flex flex-wrap items-center gap-1.5"
            >
              <button
                type="button"
                onClick={() => setCategory('all')}
                aria-pressed={category === 'all'}
                className={`rounded-full px-3 py-1.5 text-[12.5px] font-medium transition-colors cursor-pointer sq-focus ${
                  category === 'all'
                    ? 'bg-[#111315] text-white'
                    : 'bg-[#F7F8FA] text-[#6B7280] hover:bg-[#EAECEF]/70 hover:text-[#111315]'
                }`}
              >
                All
              </button>
              {OPPORTUNITY_CATEGORIES.map((cat) => {
                const selected = category === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setCategory(cat)}
                    aria-pressed={selected}
                    className={`rounded-full px-3 py-1.5 text-[12.5px] font-medium transition-colors cursor-pointer sq-focus ${
                      selected
                        ? 'bg-[#111315] text-white'
                        : 'bg-[#F7F8FA] text-[#6B7280] hover:bg-[#EAECEF]/70 hover:text-[#111315]'
                    }`}
                  >
                    {CATEGORY_PLURAL_LABELS[cat]}
                  </button>
                );
              })}
            </div>

            <div className="inline-flex self-start rounded-full border border-[#EAECEF] bg-[#F5F6F8] p-0.5 lg:self-auto">
              {(
                [
                  { key: 'best_match', label: 'Best Match' },
                  { key: 'closing_soon', label: 'Closing Soon' },
                ] as const
              ).map((opt) => {
                const active = activeSort === opt.key;
                return (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => handleSetSort(opt.key)}
                    aria-pressed={active}
                    className={`rounded-full px-3 py-1 text-[12px] font-medium transition-all cursor-pointer sq-focus ${
                      active
                        ? 'bg-white text-[#111315] shadow-[0_1px_2px_rgba(15,23,42,0.08)]'
                        : 'text-[#6B7280] hover:text-[#111315]'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Error banner */}
        {errorMsg && (
          <div
            role="alert"
            className="mt-6 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-[13px] text-[#B91C1C]"
          >
            {errorMsg}
          </div>
        )}

        {/* Loading skeleton */}
        {fetching && !data ? (
          <div className="mt-6 grid grid-cols-1 gap-5 md:grid-cols-2">
            {[0, 1, 2, 3].map((i) => (
              <div
                key={i}
                className="h-[250px] animate-pulse rounded-2xl border border-[#EAECEF] bg-[#F7F8FA]"
              />
            ))}
          </div>
        ) : items.length === 0 ? (
          /* Thoughtful Empty States */
          <div
            data-testid="feed-empty-state"
            className="mt-8 rounded-2xl border border-[#EAECEF] bg-[#F7F8FA] px-6 py-14 text-center"
          >
            <div className="mx-auto inline-flex h-10 w-10 items-center justify-center rounded-xl border border-[#EAECEF] bg-white text-[#6B7280]">
              <SlidersHorizontal className="h-4 w-4" />
            </div>
            <h2 className="mt-4 text-[17px] font-semibold tracking-[-0.015em] text-[#111315]">
              {activeTab === 'saved'
                ? 'No saved opportunities yet'
                : activeTab === 'applied'
                  ? 'No applications tracked yet'
                  : category !== 'all'
                    ? `No open ${CATEGORY_PLURAL_LABELS[category].toLowerCase()} right now`
                    : 'No verified opportunities in your feed'}
            </h2>
            <p className="mx-auto mt-1.5 max-w-[420px] text-[13.5px] text-[#6B7280]">
              {activeTab === 'saved'
                ? 'Bookmark promising grants, credits, or hackathons from For You to track their closing dates here.'
                : activeTab === 'applied'
                  ? 'Open any opportunity brief and click Mark as Applied to track your status from drafting to won.'
                  : category !== 'all'
                    ? 'Try viewing all categories or refresh your feed to check for new open programs.'
                    : 'Run a live refresh to scan for newly opened grants, startup credits, and hackathons.'}
            </p>
            <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
              {category !== 'all' && activeTab !== 'applied' && (
                <button
                  type="button"
                  onClick={() => setCategory('all')}
                  className="rounded-[10px] border border-[#EAECEF] bg-white px-4 py-2 text-[13px] font-medium text-[#111315] transition-colors hover:border-[#D5D9E0] cursor-pointer"
                >
                  Reset filters
                </button>
              )}
              {activeTab !== 'for_you' ? (
                <button
                  type="button"
                  onClick={() => handleSelectTab('for_you')}
                  className="rounded-[10px] bg-[#141517] px-4 py-2 text-[13px] font-medium text-white transition-colors hover:bg-[#23262B] cursor-pointer"
                >
                  Browse For You
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleRefresh}
                  disabled={refreshing}
                  className="rounded-[10px] bg-[#141517] px-4 py-2 text-[13px] font-medium text-white transition-colors hover:bg-[#23262B] disabled:opacity-55 cursor-pointer"
                >
                  Refresh feed
                </button>
              )}
            </div>
          </div>
        ) : activeTab === 'applied' ? (
          /* Applied Tab Compact Tracker Rows */
          <div className="mt-6 space-y-3" data-testid="applied-list">
            {items.map((item) => {
              const deadline = formatDeadlineSummary(item);
              return (
                <article
                  key={item.id}
                  data-testid="applied-row"
                  className="flex flex-col justify-between gap-4 rounded-2xl border border-[#EAECEF] bg-white p-5 transition-colors hover:border-[#D5D9E0] sm:flex-row sm:items-center"
                >
                  <div className="flex min-w-0 items-start gap-3.5">
                    <OrgLogoBadge brand={item.brand} organization={item.organization} />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-[12.5px] font-medium text-[#6B7280]">
                          {item.organization}
                        </span>
                        <CategoryPill category={item.category} />
                        <SemanticPill tone={deadline.tone} className="tabular-nums">
                          {deadline.text}
                        </SemanticPill>
                      </div>
                      <h2 className="mt-1 truncate text-[16px] font-semibold tracking-[-0.015em] text-[#111315]">
                        {item.title}
                      </h2>
                    </div>
                  </div>

                  <div className="flex shrink-0 flex-wrap items-center gap-2.5 sm:flex-nowrap">
                    <label className="sr-only" htmlFor={`status-${item.id}`}>
                      Application status for {item.title}
                    </label>
                    <select
                      id={`status-${item.id}`}
                      value={item.applicationStatus}
                      onChange={(e) =>
                        void handleStatusChange(item, e.target.value as ApplicationStatus)
                      }
                      aria-label={`Application status for ${item.title}`}
                      className="sq-input rounded-[10px] border border-[#EAECEF] bg-[#F7F8FA] px-3 py-1.5 text-[13px] font-medium text-[#111315] cursor-pointer"
                    >
                      {APPLICATION_STATUSES.map((st) => (
                        <option key={st} value={st}>
                          {APPLICATION_STATUS_LABELS[st]}
                        </option>
                      ))}
                    </select>

                    <Link
                      to={`/opportunity/${encodeURIComponent(item.id)}`}
                      className="inline-flex items-center gap-1.5 rounded-[10px] border border-[#EAECEF] bg-white px-3.5 py-1.5 text-[13px] font-medium text-[#111315] transition-colors hover:border-[#D5D9E0] hover:bg-[#F7F8FA] sq-focus"
                    >
                      <span>Open brief</span>
                      <ArrowRight className="h-3.5 w-3.5 text-[#6B7280]" />
                    </Link>
                  </div>
                </article>
              );
            })}
          </div>
        ) : (
          /* For You & Saved: Clean 2-Column Card Grid with strictly 6 elements */
          <div
            data-testid="opportunity-grid"
            className="mt-6 grid grid-cols-1 gap-5 md:grid-cols-2"
          >
            {items.map((item) => {
              const deadline = formatDeadlineSummary(item);
              return (
                <article
                  key={item.id}
                  data-testid="opportunity-card"
                  className="flex flex-col justify-between rounded-2xl border border-[#EAECEF] bg-white p-5 transition-colors hover:border-[#D5D9E0]"
                >
                  <div>
                    {/* 1. Top row: Org Brand Badge + Org Name + Category Pill + Updated pill */}
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2.5">
                        <OrgLogoBadge brand={item.brand} organization={item.organization} />
                        <span className="truncate text-[13px] font-medium text-[#6B7280]">
                          {item.organization}
                        </span>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        {item.hasUpdate && <SemanticPill tone="info">Updated</SemanticPill>}
                        <CategoryPill category={item.category} />
                      </div>
                    </div>

                    {/* 2. Title */}
                    <h2 className="mt-3.5 line-clamp-2 text-[18px] font-semibold leading-[1.3] tracking-[-0.018em] text-[#111315]">
                      <Link
                        to={`/opportunity/${encodeURIComponent(item.id)}`}
                        className="hover:text-[#1D85FF] transition-colors sq-focus rounded-sm"
                      >
                        {item.title}
                      </Link>
                    </h2>

                    {/* 3. #F7F8FA Value & Deadline Strip */}
                    <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#F7F8FA] px-3.5 py-2.5">
                      <span className="text-[14px] font-semibold text-[#111315] tabular-nums">
                        {item.valueDisplay}
                      </span>
                      <SemanticPill tone={deadline.tone} className="tabular-nums">
                        {deadline.text}
                      </SemanticPill>
                    </div>

                    {/* 4. Why it fits you (1 crisp line) */}
                    <p className="mt-3.5 line-clamp-1 text-[13.5px] text-[#6B7280]">
                      {item.whyItFits}
                    </p>

                    {/* 5. Eligibility pills (max 3) */}
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {item.eligibilityPills.slice(0, 3).map((pill) => (
                        <span
                          key={pill}
                          className="rounded-full bg-[#F5F6F8] px-2.5 py-0.5 text-[11.5px] font-medium text-[#374151]"
                        >
                          {pill}
                        </span>
                      ))}
                    </div>
                  </div>

                  {/* 6. Footer actions */}
                  <div className="mt-5 flex items-center justify-between border-t border-[#F1F3F5] pt-3.5">
                    <Link
                      to={`/opportunity/${encodeURIComponent(item.id)}`}
                      className="inline-flex items-center gap-1.5 text-[13.5px] font-medium text-[#111315] transition-colors hover:text-[#1D85FF] sq-focus rounded-md"
                    >
                      <span>Open brief</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Link>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => void handleToggleSave(item)}
                        aria-pressed={item.saved}
                        className={`inline-flex items-center gap-1.5 rounded-[9px] border px-2.5 py-1.5 text-[12.5px] font-medium transition-colors cursor-pointer sq-focus ${
                          item.saved
                            ? 'border-[#1D85FF]/30 bg-[#EFF6FF] text-[#1D6FE2]'
                            : 'border-[#EAECEF] bg-white text-[#6B7280] hover:border-[#D5D9E0] hover:text-[#111315]'
                        }`}
                      >
                        <Bookmark className={`h-3.5 w-3.5 ${item.saved ? 'fill-current' : ''}`} />
                        <span>{item.saved ? 'Saved' : 'Save'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => void handleHide(item)}
                        aria-label={`Hide ${item.title}`}
                        className="inline-flex items-center gap-1 rounded-[9px] border border-[#EAECEF] bg-white px-2.5 py-1.5 text-[12.5px] font-medium text-[#6B7280] transition-colors hover:border-[#D5D9E0] hover:text-[#111315] cursor-pointer sq-focus"
                      >
                        <EyeOff className="h-3.5 w-3.5" />
                        <span>Hide</span>
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </main>
    </div>
  );
}
