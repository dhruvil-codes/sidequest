import { useRef } from 'react';
import type { OpportunityCardDTO } from '../../../shared/types';
import {
  Bookmark,
  CheckCircle,
  Icon,
  Launch,
  MagicWand,
  ViewOff,
} from '@/components/quartz/icon';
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
              <span>Prep in chat</span>
            </Button>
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
  onSelectOpportunity,
  onToggleSave,
  onToggleApplied,
  onHide,
  onPrepInChat,
}: OpportunityGridProps) {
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
