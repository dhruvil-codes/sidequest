import type {
  DeadlineBucketKey,
  FundingTimelineDTO,
  OpportunityCategory,
} from '../../../shared/types';
import { Button } from '@/components/quartz/ui/button';
import { Chip, ChipGroup } from '@/components/quartz/ui/chip';
import { CATEGORY_LABELS, formatCompactUsd } from '../lib/format';

export interface FundingTimelineSvgProps {
  timeline: FundingTimelineDTO;
  activeCategory: OpportunityCategory | null;
  activeBucket: DeadlineBucketKey | null;
  onSelectCategory: (category: OpportunityCategory | null) => void;
  onSelectBucket: (bucket: DeadlineBucketKey | null) => void;
  onSelectOpportunity: (opportunityId: string) => void;
}

const BAR_WIDTH = 420;
const BAR_HEIGHT = 16;
const AXIS_WIDTH = 440;
const AXIS_HEIGHT = 68;
const AXIS_LEFT = 16;
const AXIS_RIGHT = 424;

const AXIS_MARKERS = [
  { label: 'Today', pct: 0 },
  { label: '7d', pct: 25 },
  { label: '14d', pct: 50 },
  { label: '30d', pct: 78 },
  { label: 'Rolling', pct: 100 },
];

export function FundingTimelineSvg({
  timeline,
  activeCategory,
  activeBucket,
  onSelectCategory,
  onSelectBucket,
  onSelectOpportunity,
}: FundingTimelineSvgProps) {
  if (timeline.openCount === 0) return null;

  let cursorX = 0;
  const segments = timeline.byCategory.map((cat) => {
    const rawW =
      timeline.totalValueUsd > 0
        ? (cat.valueUsd / timeline.totalValueUsd) * BAR_WIDTH
        : BAR_WIDTH / Math.max(1, timeline.byCategory.length);
    const width = Math.max(10, Math.min(BAR_WIDTH - cursorX, rawW));
    const x = cursorX;
    cursorX += width;
    return { ...cat, x, width };
  });

  // Stretch final segment to fill cleanly to BAR_WIDTH
  if (segments.length > 0 && cursorX < BAR_WIDTH) {
    segments[segments.length - 1].width += BAR_WIDTH - cursorX;
  }

  return (
    <section
      className="frame rounded-frame bg-page overflow-hidden"
      data-testid="funding-timeline-strip"
    >
      <div className="grid grid-cols-1 divide-y divide-hair lg:grid-cols-2 lg:divide-y-0 lg:divide-x">
        {/* Left Band: Funding Mix SVG */}
        <div className="p-4 sm:p-5 space-y-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <div className="type-label-sm text-text-3">Matched non-dilutive value</div>
              <div className="flex flex-wrap items-baseline gap-2 mt-0.5">
                <span className="type-stat text-text-1 data" data-testid="timeline-total-value">
                  {formatCompactUsd(timeline.totalValueUsd)}
                </span>
                <span className="type-body-sm text-text-2 data">
                  across {timeline.openCount} verified open call{timeline.openCount === 1 ? '' : 's'}
                </span>
              </div>
            </div>
            {activeCategory && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => onSelectCategory(null)}
              >
                All kinds
              </Button>
            )}
          </div>

          <svg
            viewBox={`0 0 ${BAR_WIDTH} ${BAR_HEIGHT}`}
            preserveAspectRatio="none"
            role="img"
            aria-label={`Funding mix totaling ${formatCompactUsd(timeline.totalValueUsd)} across ${timeline.byCategory.length} categories`}
            className="w-full h-4 block overflow-hidden rounded-inner bg-well"
          >
            {segments.map((seg) => {
              const dimmed = activeCategory !== null && activeCategory !== seg.category;
              return (
                <g
                  key={seg.category}
                  data-kind={seg.quartzKind}
                  className={dimmed ? 'sq-graph-interactive opacity-25' : 'sq-graph-interactive'}
                  role="button"
                  tabIndex={0}
                  aria-label={`${CATEGORY_LABELS[seg.category]}: ${formatCompactUsd(seg.valueUsd)}, ${seg.count} open`}
                  onClick={() =>
                    onSelectCategory(activeCategory === seg.category ? null : seg.category)
                  }
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onSelectCategory(activeCategory === seg.category ? null : seg.category);
                    }
                  }}
                >
                  <rect
                    x={seg.x}
                    y={0}
                    width={Math.max(2, seg.width - 1.5)}
                    height={BAR_HEIGHT}
                    className="fill-accent-mark"
                  />
                </g>
              );
            })}
          </svg>

          <ChipGroup>
            {timeline.byCategory.map((cat) => (
              <Chip
                key={cat.category}
                size="xs"
                kind={cat.quartzKind}
                pressed={activeCategory === cat.category}
                count={cat.count}
                onPressedChange={() =>
                  onSelectCategory(activeCategory === cat.category ? null : cat.category)
                }
                data-testid={`timeline-cat-${cat.category}`}
              >
                <span>{CATEGORY_LABELS[cat.category]}</span>
                <span className="text-text-3 data">{formatCompactUsd(cat.valueUsd)}</span>
              </Chip>
            ))}
          </ChipGroup>
        </div>

        {/* Right Band: 30-Day Deadline Urgency Axis SVG */}
        <div className="p-4 sm:p-5 space-y-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <div className="type-label-sm text-text-3">30-day deadline horizon</div>
              <div className="flex flex-wrap items-center gap-3 mt-0.5 type-body-sm">
                <span
                  data-status={timeline.urgentCount > 0 ? 'warn' : undefined}
                  className={timeline.urgentCount > 0 ? 'text-warn-text data' : 'text-text-2 data'}
                >
                  {timeline.urgentCount} closing within 7d
                </span>
                <span className="text-text-2 data">{timeline.rollingCount} rolling open</span>
              </div>
            </div>
            {activeBucket && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => onSelectBucket(null)}
              >
                All deadlines
              </Button>
            )}
          </div>

          <svg
            viewBox={`0 0 ${AXIS_WIDTH} ${AXIS_HEIGHT}`}
            role="img"
            aria-label="Opportunity deadline timeline across the next 30 days and rolling calls"
            className="w-full h-auto block"
          >
            {/* Base axis line */}
            <line
              x1={AXIS_LEFT}
              y1={36}
              x2={AXIS_RIGHT}
              y2={36}
              strokeWidth={1.25}
              className="stroke-hair"
            />

            {/* Axis reference ticks & labels */}
            {AXIS_MARKERS.map((marker) => {
              const x = AXIS_LEFT + (marker.pct / 100) * (AXIS_RIGHT - AXIS_LEFT);
              return (
                <g key={marker.label}>
                  <line
                    x1={x}
                    y1={32}
                    x2={x}
                    y2={42}
                    strokeWidth={1}
                    className="stroke-strong"
                  />
                  <text
                    x={x}
                    y={58}
                    textAnchor={
                      marker.pct === 0 ? 'start' : marker.pct === 100 ? 'end' : 'middle'
                    }
                    className="fill-text-3 type-label-sm"
                  >
                    {marker.label}
                  </text>
                </g>
              );
            })}

            {/* Clickable opportunity ticks plotted along the deadline axis */}
            {timeline.ticks.map((tick, idx) => {
              const clampedPct = Math.max(2, Math.min(98, tick.axisPositionPct));
              const x = AXIS_LEFT + (clampedPct / 100) * (AXIS_RIGHT - AXIS_LEFT);
              const staggerY = idx % 2 === 0 ? 12 : 20;
              const dimmed =
                (activeBucket !== null && activeBucket !== tick.bucket) ||
                (activeCategory !== null && activeCategory !== tick.category);
              return (
                <g
                  key={tick.opportunityId}
                  data-kind={tick.urgent ? undefined : tick.quartzKind}
                  data-status={tick.urgent ? 'warn' : undefined}
                  role="button"
                  tabIndex={0}
                  aria-label={`${tick.title}, ${tick.valueDisplay}, ${tick.isRolling ? 'Rolling' : tick.daysLeft !== null ? `${tick.daysLeft} days left` : 'Open'}`}
                  className={dimmed ? 'sq-graph-interactive opacity-25' : 'sq-graph-interactive'}
                  onClick={() => onSelectOpportunity(tick.opportunityId)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onSelectOpportunity(tick.opportunityId);
                    }
                  }}
                >
                  <title>
                    {tick.title} ({tick.organization}) - {tick.valueDisplay}
                  </title>
                  <line
                    x1={x}
                    y1={staggerY + 4}
                    x2={x}
                    y2={36}
                    strokeWidth={2}
                    className="stroke-accent-line"
                  />
                  <rect
                    x={x - 4}
                    y={staggerY - 4}
                    width={8}
                    height={8}
                    rx={2}
                    className="fill-accent-mark stroke-accent-line"
                    strokeWidth={1.25}
                  />
                </g>
              );
            })}
          </svg>

          <ChipGroup>
            {timeline.buckets
              .filter((b) => b.count > 0)
              .map((bucket) => (
                <Chip
                  key={bucket.key}
                  size="xs"
                  pressed={activeBucket === bucket.key}
                  count={bucket.count}
                  onPressedChange={() =>
                    onSelectBucket(activeBucket === bucket.key ? null : bucket.key)
                  }
                  data-testid={`timeline-bucket-${bucket.key}`}
                >
                  {bucket.label}
                </Chip>
              ))}
          </ChipGroup>
        </div>
      </div>
    </section>
  );
}
