import { useRef, useState } from 'react';
import {
  FAST_PREP_CREDIT_COST,
  type BatchPrepResponseDTO,
  type OpportunityCardDTO,
} from '../../../shared/types';
import {
  Bookmark,
  CheckCircle,
  Flash,
  Icon,
  Launch,
  MagicWand,
  Notification,
  ViewOff,
} from '@/components/quartz/icon';
import { Alert, AlertDescription, AlertTitle } from '@/components/quartz/ui/alert';
import { Badge } from '@/components/quartz/ui/badge';
import { Button } from '@/components/quartz/ui/button';
import {
  Card,
  CardContent,
  CardFooter,
  CardHeader,
} from '@/components/quartz/ui/card';
import { Chip, ChipGroup } from '@/components/quartz/ui/chip';
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyTitle,
} from '@/components/quartz/ui/empty-state';
import {
  SegmentedControl,
  SegmentedControlItem,
} from '@/components/quartz/ui/segmented-control';
import { useUiGeneration } from '../hooks/useUiGeneration';
import { CATEGORY_KIND } from '../lib/categoryKind';
import {
  CATEGORY_LABELS,
  formatDeadlineSummary,
  isSafeExternalHttpsUrl,
} from '../lib/format';
import { OrgLogoBadge } from './OrgLogoBadge';

export interface ActiveFilterBadge {
  key: string;
  label: string;
  onClear: () => void;
}

export interface OpportunityGridProps {
  opportunities: OpportunityCardDTO[];
  totalCount: number;
  generationKey: string;
  sort: 'best_match' | 'closing_soon';
  onSortChange: (next: 'best_match' | 'closing_soon') => void;
  activeFilters: ActiveFilterBadge[];
  onClearAllFilters: () => void;
  selectedOpportunityId: string | null;
  isWatched?: (opp: OpportunityCardDTO) => boolean;
  watchingOppId?: string | null;
  onWatchOpportunity?: (opp: OpportunityCardDTO) => Promise<void>;
  batchPrepping?: boolean;
  onBatchPrepTop3?: (opportunityIds: string[]) => Promise<BatchPrepResponseDTO | null>;
  onSelectOpportunity: (opp: OpportunityCardDTO) => void;
  onToggleSave: (opp: OpportunityCardDTO) => Promise<void>;
  onToggleApplied: (opp: OpportunityCardDTO) => Promise<void>;
  onHide: (opp: OpportunityCardDTO) => Promise<void>;
  onPrepInChat: (opp: OpportunityCardDTO) => void;
}

interface OpportunityGridCardProps {
  opp: OpportunityCardDTO;
  index: number;
  generationKey: string;
  selected: boolean;
  watched: boolean;
  watching: boolean;
  onWatch?: () => void;
  onSelect: () => void;
  onToggleSave: () => void;
  onToggleApplied: () => void;
  onHide: () => void;
  onPrepInChat: () => void;
}

function OpportunityGridCard({
  opp,
  index,
  generationKey,
  selected,
  watched,
  watching,
  onWatch,
  onSelect,
  onToggleSave,
  onToggleApplied,
  onHide,
  onPrepInChat,
}: OpportunityGridCardProps) {
  const cardRef = useRef<HTMLDivElement>(null);

  useUiGeneration(cardRef, {
    enabled: index < 6 && Boolean(generationKey),
    triggerKey: generationKey,
    variant: 'generation',
    mode: 'skeleton',
    duration: 1700,
    delay: 120 + index * 180,
    maxParts: 28,
  });

  const deadline = formatDeadlineSummary(opp);
  const safeHref = isSafeExternalHttpsUrl(opp.officialUrl) ? opp.officialUrl : null;
  const isUrgent = deadline.tone === 'amber';

  return (
    <div
      ref={cardRef}
      data-testid={`opportunity-card-${opp.id}`}
      data-selected={selected ? 'true' : undefined}
    >
      <Card data-kind={CATEGORY_KIND[opp.category]}>
        <CardHeader className="items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2.5">
            <OrgLogoBadge
              brand={opp.brand}
              organization={opp.organization}
              size="sm"
            />
            <span className="type-label-sm text-text-2 truncate">
              {opp.organization}
            </span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <Badge kind={CATEGORY_KIND[opp.category]} size="sm">
              {CATEGORY_LABELS[opp.category]}
            </Badge>
            {opp.hasPrepBrief && (
              <Badge variant="outline" size="sm">
                Prep saved
              </Badge>
            )}
          </div>
        </CardHeader>

        <CardContent className="space-y-3 flex-1">
          <div className="space-y-1">
            <Button
              variant="link"
              size="sm"
              onClick={onSelect}
              className="justify-start text-start whitespace-normal"
            >
              <span className="type-heading-xs text-text-1">{opp.title}</span>
            </Button>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 type-body-sm">
              <span className="type-label text-text-1 data">{opp.valueDisplay}</span>
              <span
                data-status={isUrgent ? 'warn' : undefined}
                className={isUrgent ? 'text-warn-text data' : 'text-text-2 data'}
              >
                {deadline.text}
              </span>
              <span className="text-text-3 data">{opp.matchScore}% match</span>
            </div>
          </div>

          <p className="type-body text-text-2">{opp.whyItFits}</p>

          {opp.eligibilityPills.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {opp.eligibilityPills.slice(0, 3).map((pill) => (
                <Badge key={pill} variant="outline" size="sm">
                  {pill}
                </Badge>
              ))}
            </div>
          )}
        </CardContent>

        <CardFooter className="flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            {safeHref && (
              <Button
                variant="secondary"
                size="sm"
                nativeButton={false}
                role="link"
                data-testid={`card-apply-${opp.id}`}
                render={
                  <a href={safeHref} target="_blank" rel="noopener noreferrer" />
                }
              >
                <Icon icon={Launch} size={12} />
                <span>Apply on {opp.organization}</span>
              </Button>
            )}
            <Button
              variant="secondary"
              size="sm"
              onClick={onPrepInChat}
              data-testid={`card-prep-${opp.id}`}
            >
              <Icon icon={MagicWand} size={12} />
              <span>{opp.hasPrepBrief ? 'Open prep' : `Fast Prep (${FAST_PREP_CREDIT_COST} cr)`}</span>
            </Button>
            {onWatch && (
              <Button
                variant={watched ? 'secondary' : 'ghost'}
                size="sm"
                pressed={watched}
                pending={watching}
                pendingLabel="Watching..."
                onClick={onWatch}
                data-testid={`card-watch-${opp.id}`}
              >
                <Icon icon={Notification} size={12} />
                <span>{watched ? 'Watching' : 'Watch portal'}</span>
              </Button>
            )}
          </div>

          <div className="flex items-center gap-1">
            <Button
              variant="ghost"
              size="icon-sm"
              pressed={opp.saved}
              aria-label={opp.saved ? `Unsave ${opp.title}` : `Save ${opp.title}`}
              onPressedChange={() => onToggleSave()}
              data-testid={`card-save-${opp.id}`}
            >
              <Icon icon={Bookmark} size={12} />
            </Button>
            <Button
              variant="ghost"
              size="icon-sm"
              pressed={opp.applied}
              aria-label={
                opp.applied ? `Unmark ${opp.title} as applied` : `Mark ${opp.title} as applied`
              }
              onPressedChange={() => onToggleApplied()}
              data-testid={`card-applied-${opp.id}`}
            >
              <Icon icon={CheckCircle} size={12} />
            </Button>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={`Hide ${opp.title}`}
              onClick={onHide}
              data-testid={`card-hide-${opp.id}`}
            >
              <Icon icon={ViewOff} size={12} />
            </Button>
          </div>
        </CardFooter>
      </Card>
    </div>
  );
}

export function OpportunityGrid({
  opportunities,
  totalCount,
  generationKey,
  sort,
  onSortChange,
  activeFilters,
  onClearAllFilters,
  selectedOpportunityId,
  isWatched,
  watchingOppId,
  onWatchOpportunity,
  batchPrepping = false,
  onBatchPrepTop3,
  onSelectOpportunity,
  onToggleSave,
  onToggleApplied,
  onHide,
  onPrepInChat,
}: OpportunityGridProps) {
  const [confirmBatchOpen, setConfirmBatchOpen] = useState(false);
  const [batchSummary, setBatchSummary] = useState<BatchPrepResponseDTO | null>(null);

  const top3Targets = opportunities.slice(0, 3);
  const unpreppedCount = top3Targets.filter((o) => !o.hasPrepBrief).length;
  const cachedCount = top3Targets.length - unpreppedCount;
  const estimatedBatchCost = unpreppedCount * FAST_PREP_CREDIT_COST;

  const handleConfirmBatchPrep = async () => {
    if (!onBatchPrepTop3 || top3Targets.length === 0) return;
    const res = await onBatchPrepTop3(top3Targets.map((o) => o.id));
    setConfirmBatchOpen(false);
    if (res) {
      setBatchSummary(res);
    }
  };

  return (
    <section className="space-y-4" data-testid="opportunity-grid-section">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="type-heading-xs text-text-1">Verified open opportunities</h2>
          <span className="type-body-sm text-text-3 data" data-testid="opportunity-grid-count">
            {opportunities.length === totalCount
              ? `${totalCount} verified`
              : `${opportunities.length} of ${totalCount} shown`}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onBatchPrepTop3 && top3Targets.length > 0 && (
            <Button
              variant="secondary"
              size="sm"
              pending={batchPrepping}
              pendingLabel="Prepping top 3..."
              onClick={() => {
                setBatchSummary(null);
                setConfirmBatchOpen((prev) => !prev);
              }}
              data-testid="batch-prep-top3-btn"
            >
              <Icon icon={Flash} size={12} />
              <span>
                Prep Top {top3Targets.length} (
                {estimatedBatchCost > 0 ? `${estimatedBatchCost} cr` : '0 cr cached'})
              </span>
            </Button>
          )}

          <SegmentedControl
            size="xs"
            value={sort}
            onValueChange={(next) => {
              if (next === 'best_match' || next === 'closing_soon') {
                onSortChange(next);
              }
            }}
            data-testid="opportunity-sort-control"
          >
            <SegmentedControlItem value="best_match">Best match</SegmentedControlItem>
            <SegmentedControlItem value="closing_soon">Closing soon</SegmentedControlItem>
          </SegmentedControl>
        </div>
      </div>

      {/* Inline Batch Prep Confirmation Strip */}
      {confirmBatchOpen && top3Targets.length > 0 && (
        <div
          className="frame rounded-frame bg-well p-4 space-y-3"
          data-testid="batch-prep-confirm-panel"
        >
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="space-y-1">
              <h3 className="type-label text-text-1">
                Confirm Fast Prep for Top {top3Targets.length} matches
              </h3>
              <p className="type-body-sm text-text-2">
                {estimatedBatchCost > 0
                  ? `Generates Fast Prep Briefs sequentially for ${unpreppedCount} unprepped call${unpreppedCount === 1 ? '' : 's'} using ${estimatedBatchCost} Context.dev credits${cachedCount > 0 ? ` (${cachedCount} already cached at 0 cr)` : ''}.`
                  : `All ${top3Targets.length} top matches already have saved briefs (0 credits).`}
              </p>
            </div>
            <Badge variant="outline" size="sm">
              <span className="data">{estimatedBatchCost} credits</span>
            </Badge>
          </div>

          <ul className="space-y-1 type-body-sm text-text-2">
            {top3Targets.map((item) => (
              <li key={item.id} className="flex items-center justify-between gap-2">
                <span className="truncate">
                  {item.title} ({item.organization})
                </span>
                <span className="type-label-sm text-text-3 shrink-0 data">
                  {item.hasPrepBrief ? '0 cr (cached)' : `${FAST_PREP_CREDIT_COST} cr`}
                </span>
              </li>
            ))}
          </ul>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="primary"
              size="sm"
              pending={batchPrepping}
              pendingLabel="Running Fast Prep..."
              onClick={() => {
                void handleConfirmBatchPrep();
              }}
              data-testid="confirm-batch-prep-btn"
            >
              <Icon icon={MagicWand} size={12} />
              <span>Run Fast Prep ({estimatedBatchCost} cr)</span>
            </Button>
            <Button
              variant="ghost"
              size="sm"
              disabled={batchPrepping}
              onClick={() => setConfirmBatchOpen(false)}
            >
              Cancel
            </Button>
          </div>
        </div>
      )}

      {/* Batch Prep Result Summary */}
      {batchSummary && (
        <Alert
          size="sm"
          status={
            batchSummary.results.some((r) => r.status === 'insufficient_credits' || r.status === 'failed')
              ? 'warn'
              : undefined
          }
          onDismiss={() => setBatchSummary(null)}
          data-testid="batch-prep-result-banner"
        >
          <AlertTitle>
            Batch Fast Prep complete ({batchSummary.totalCreditsSpent} credits spent)
          </AlertTitle>
          <AlertDescription>
            <ul className="mt-1 space-y-0.5">
              {batchSummary.results.map((item) => (
                <li key={item.opportunityId}>
                  {item.title}:{' '}
                  {item.status === 'generated'
                    ? `Fast Prep ready (${item.creditsSpent} cr)`
                    : item.status === 'already_prepped'
                      ? 'Already saved (0 cr skipped)'
                      : item.status === 'insufficient_credits'
                        ? 'Skipped (insufficient credits)'
                        : item.error || 'Failed'}
                </li>
              ))}
            </ul>
          </AlertDescription>
        </Alert>
      )}

      {/* Active filter chips */}
      {activeFilters.length > 0 && (
        <div className="flex flex-wrap items-center gap-2" data-testid="active-filter-bar">
          <ChipGroup>
            {activeFilters.map((filter) => (
              <Chip
                key={filter.key}
                size="xs"
                onRemove={filter.onClear}
                removeLabel={`Clear filter ${filter.label}`}
              >
                {filter.label}
              </Chip>
            ))}
          </ChipGroup>
          {activeFilters.length > 1 && (
            <Button variant="ghost" size="sm" onClick={onClearAllFilters}>
              Clear all
            </Button>
          )}
        </div>
      )}

      {/* Grid or Empty State */}
      {opportunities.length === 0 ? (
        <Empty reason="no-results" variant="framed">
          <EmptyTitle>No verified opportunities match this filter</EmptyTitle>
          <EmptyDescription>
            Clear one of the active graph, timeline, or chat filters to see all open matches.
          </EmptyDescription>
          <EmptyContent>
            <Button variant="secondary" size="sm" onClick={onClearAllFilters}>
              Clear filters
            </Button>
          </EmptyContent>
        </Empty>
      ) : (
        <div
          className="grid grid-cols-1 gap-4 md:grid-cols-2"
          data-testid="opportunity-grid"
        >
          {opportunities.map((opp, idx) => (
            <OpportunityGridCard
              key={opp.id}
              opp={opp}
              index={idx}
              generationKey={generationKey}
              selected={selectedOpportunityId === opp.id}
              watched={Boolean(isWatched?.(opp))}
              watching={watchingOppId === opp.id}
              onWatch={
                onWatchOpportunity
                  ? () => {
                      void onWatchOpportunity(opp);
                    }
                  : undefined
              }
              onSelect={() => onSelectOpportunity(opp)}
              onToggleSave={() => {
                void onToggleSave(opp);
              }}
              onToggleApplied={() => {
                void onToggleApplied(opp);
              }}
              onHide={() => {
                void onHide(opp);
              }}
              onPrepInChat={() => onPrepInChat(opp)}
            />
          ))}
        </div>
      )}
    </section>
  );
}
