import { useMemo, useRef, useState, type KeyboardEvent } from 'react';
import type {
  OpportunityCardDTO,
  WorkspaceGraphDTO,
  WorkspaceGraphNodeDTO,
} from '../../../shared/types';
import {
  Bookmark,
  CheckCircle,
  Close,
  DataTable,
  Flow,
  Icon,
  Launch,
  MagicWand,
  Notification,
} from '@/components/quartz/icon';
import { Badge } from '@/components/quartz/ui/badge';
import { Button } from '@/components/quartz/ui/button';
import { Chip, ChipGroup } from '@/components/quartz/ui/chip';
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

export interface BuilderOpportunityGraphProps {
  graph: WorkspaceGraphDTO;
  opportunities: OpportunityCardDTO[];
  generationKey: string;
  selectedNodeId: string | null;
  chatHighlightedNodeIds: string[];
  isWatched?: (opp: OpportunityCardDTO) => boolean;
  watchingOppId?: string | null;
  onWatchOpportunity?: (opp: OpportunityCardDTO) => Promise<void>;
  onSelectNode: (node: WorkspaceGraphNodeDTO | null) => void;
  onToggleSave: (opp: OpportunityCardDTO) => Promise<void>;
  onToggleApplied: (opp: OpportunityCardDTO) => Promise<void>;
  onPrepInChat: (opp: OpportunityCardDTO) => void;
}

const SVG_WIDTH = 960;
const HEADER_Y = 24;
const TOP_PAD = 44;
const BOTTOM_PAD = 24;

const COL_CONFIG = {
  source: { x: 16, width: 204, nodeH: 54, gap: 14 },
  entity: { x: 332, width: 264, nodeH: 48, gap: 10 },
  opportunity: { x: 706, width: 238, nodeH: 52, gap: 10 },
} as const;

interface PositionedNode {
  node: WorkspaceGraphNodeDTO;
  x: number;
  y: number;
  width: number;
  height: number;
  cy: number;
  leftX: number;
  rightX: number;
}

function truncateText(text: string, maxChars: number): string {
  if (text.length <= maxChars) return text;
  return `${text.slice(0, Math.max(4, maxChars - 1)).trimEnd()}...`;
}

function entityTypeTag(entityType?: WorkspaceGraphNodeDTO['entityType']): string {
  switch (entityType) {
    case 'startup':
      return 'Startup';
    case 'project':
      return 'Project';
    case 'skill':
      return 'Stack';
    case 'domain':
      return 'Domain';
    default:
      return 'Signal';
  }
}

export function BuilderOpportunityGraph({
  graph,
  opportunities,
  generationKey,
  selectedNodeId,
  chatHighlightedNodeIds,
  isWatched,
  watchingOppId,
  onWatchOpportunity,
  onSelectNode,
  onToggleSave,
  onToggleApplied,
  onPrepInChat,
}: BuilderOpportunityGraphProps) {
  const graphPanelRef = useRef<HTMLElement>(null);
  const [hoveredNodeId, setHoveredNodeId] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<'graph' | 'table'>('graph');
  const [focusedNodeId, setFocusedNodeId] = useState<string | null>(null);
  const nodeRefs = useRef<Map<string, SVGGElement>>(new Map());

  useUiGeneration(graphPanelRef, {
    enabled: graph.nodes.length > 0,
    triggerKey: generationKey,
    variant: 'ui',
    responsiveTexts: true,
    duration: 2400,
    steps: [
      'Mapping profile sources',
      'Extracting startups and stack',
      'Linking verified calls',
      'Checking open deadlines',
    ],
    done: 'Builder graph ready',
    title: 'BuilderOpportunityGraph',
    maxParts: 56,
  });

  const oppById = useMemo(() => {
    const map = new Map<string, OpportunityCardDTO>();
    for (const opp of opportunities) {
      map.set(opp.id, opp);
    }
    return map;
  }, [opportunities]);

  const nodeById = useMemo(() => {
    const map = new Map<string, WorkspaceGraphNodeDTO>();
    for (const node of graph.nodes) {
      map.set(node.id, node);
    }
    return map;
  }, [graph.nodes]);

  // Compute deterministic vertical layout for all 3 columns
  const layout = useMemo(() => {
    const colHeights = {
      source:
        graph.sources.length * COL_CONFIG.source.nodeH +
        Math.max(0, graph.sources.length - 1) * COL_CONFIG.source.gap,
      entity:
        graph.entities.length * COL_CONFIG.entity.nodeH +
        Math.max(0, graph.entities.length - 1) * COL_CONFIG.entity.gap,
      opportunity:
        graph.opportunities.length * COL_CONFIG.opportunity.nodeH +
        Math.max(0, graph.opportunities.length - 1) * COL_CONFIG.opportunity.gap,
    };

    const maxBodyH = Math.max(260, colHeights.source, colHeights.entity, colHeights.opportunity);
    const totalHeight = TOP_PAD + maxBodyH + BOTTOM_PAD;

    const positioned = new Map<string, PositionedNode>();

    const placeColumn = (
      nodes: WorkspaceGraphNodeDTO[],
      colKey: 'source' | 'entity' | 'opportunity'
    ) => {
      const cfg = COL_CONFIG[colKey];
      const blockH =
        nodes.length * cfg.nodeH + Math.max(0, nodes.length - 1) * cfg.gap;
      const startY = TOP_PAD + Math.max(0, (maxBodyH - blockH) / 2);

      nodes.forEach((node, idx) => {
        const y = startY + idx * (cfg.nodeH + cfg.gap);
        positioned.set(node.id, {
          node,
          x: cfg.x,
          y,
          width: cfg.width,
          height: cfg.nodeH,
          cy: y + cfg.nodeH / 2,
          leftX: cfg.x,
          rightX: cfg.x + cfg.width,
        } as PositionedNode);
      });
    };

    placeColumn(graph.sources, 'source');
    placeColumn(graph.entities, 'entity');
    placeColumn(graph.opportunities, 'opportunity');

    return { positioned, totalHeight };
  }, [graph.sources, graph.entities, graph.opportunities]);

  // Compute full upstream & downstream connected path for active hover or selection
  const activeAnchorId = hoveredNodeId ?? selectedNodeId;

  const { activeNodeSet, activeEdgeSet } = useMemo(() => {
    if (!activeAnchorId) {
      if (chatHighlightedNodeIds.length > 0) {
        const set = new Set(chatHighlightedNodeIds);
        const edgeSet = new Set<string>();
        for (const edge of graph.edges) {
          if (set.has(edge.from) && set.has(edge.to)) {
            edgeSet.add(edge.id);
          }
        }
        return { activeNodeSet: set, activeEdgeSet: edgeSet };
      }
      return { activeNodeSet: null, activeEdgeSet: null };
    }

    const nodes = new Set<string>([activeAnchorId]);
    const edges = new Set<string>();

    // Walk forward (source -> entity -> opportunity)
    const forwardQueue = [activeAnchorId];
    while (forwardQueue.length > 0) {
      const curr = forwardQueue.shift()!;
      for (const edge of graph.edges) {
        if (edge.from === curr) {
          edges.add(edge.id);
          if (!nodes.has(edge.to)) {
            nodes.add(edge.to);
            forwardQueue.push(edge.to);
          }
        }
      }
    }

    // Walk backward (opportunity -> entity -> source)
    const backwardQueue = [activeAnchorId];
    while (backwardQueue.length > 0) {
      const curr = backwardQueue.shift()!;
      for (const edge of graph.edges) {
        if (edge.to === curr) {
          edges.add(edge.id);
          if (!nodes.has(edge.from)) {
            nodes.add(edge.from);
            backwardQueue.push(edge.from);
          }
        }
      }
    }

    return { activeNodeSet: nodes, activeEdgeSet: edges };
  }, [activeAnchorId, chatHighlightedNodeIds, graph.edges]);

  const selectedNode = selectedNodeId ? (nodeById.get(selectedNodeId) ?? null) : null;
  const selectedOpportunity =
    selectedNode?.column === 'opportunity' && selectedNode.opportunityId
      ? (oppById.get(selectedNode.opportunityId) ?? null)
      : null;

  const columnsList = useMemo(
    () => [graph.sources, graph.entities, graph.opportunities],
    [graph.sources, graph.entities, graph.opportunities]
  );

  const focusNodeById = (id: string) => {
    setFocusedNodeId(id);
    const el = nodeRefs.current.get(id);
    el?.focus();
  };

  const handleNodeKeyDown = (
    event: KeyboardEvent<SVGGElement>,
    colIndex: number,
    rowIndex: number,
    node: WorkspaceGraphNodeDTO
  ) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      onSelectNode(selectedNodeId === node.id ? null : node);
      return;
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      onSelectNode(null);
      return;
    }
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      const col = columnsList[colIndex];
      const next = col[(rowIndex + 1) % col.length];
      if (next) focusNodeById(next.id);
      return;
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault();
      const col = columnsList[colIndex];
      const prev = col[(rowIndex - 1 + col.length) % col.length];
      if (prev) focusNodeById(prev.id);
      return;
    }
    if (event.key === 'ArrowRight') {
      event.preventDefault();
      const nextCol = columnsList[(colIndex + 1) % columnsList.length];
      const target = nextCol[Math.min(rowIndex, nextCol.length - 1)];
      if (target) focusNodeById(target.id);
      return;
    }
    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      const prevCol = columnsList[(colIndex - 1 + columnsList.length) % columnsList.length];
      const target = prevCol[Math.min(rowIndex, prevCol.length - 1)];
      if (target) focusNodeById(target.id);
    }
  };

  const firstFocusableId =
    focusedNodeId ??
    selectedNodeId ??
    graph.sources[0]?.id ??
    graph.entities[0]?.id ??
    graph.opportunities[0]?.id ??
    null;

  // Build tabular provenance rows for Table View
  const tableRows = useMemo(() => {
    return graph.opportunities.map((oppNode) => {
      const incomingEntityIds = graph.edges
        .filter((e) => e.to === oppNode.id)
        .map((e) => e.from);
      const entityLabels = incomingEntityIds
        .map((id) => nodeById.get(id)?.label)
        .filter((v): v is string => Boolean(v));
      const sourceIds = new Set(
        graph.edges
          .filter((e) => incomingEntityIds.includes(e.to))
          .map((e) => e.from)
      );
      const sourceLabels = Array.from(sourceIds)
        .map((id) => nodeById.get(id)?.label)
        .filter((v): v is string => Boolean(v));
      const opp = oppNode.opportunityId ? oppById.get(oppNode.opportunityId) : undefined;
      return { oppNode, opp, entityLabels, sourceLabels };
    });
  }, [graph.opportunities, graph.edges, nodeById, oppById]);

  if (graph.nodes.length === 0) return null;

  return (
    <section
      ref={graphPanelRef}
      className="frame rounded-frame bg-page overflow-hidden"
      data-testid="builder-opportunity-graph"
    >
      {/* Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-hair px-4 py-3 sm:px-5">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <h2 className="type-label text-text-1">Builder-to-Opportunity graph</h2>
          <span className="type-body-sm text-text-3 data">
            {graph.sources.length} sources, {graph.entities.length} signals,{' '}
            {graph.opportunities.length} verified calls
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {selectedNode && (
            <Chip
              size="xs"
              onRemove={() => onSelectNode(null)}
              removeLabel={`Clear filter ${selectedNode.label}`}
              data-testid="graph-active-filter-chip"
            >
              <span>Filtered: {selectedNode.label}</span>
            </Chip>
          )}

          <SegmentedControl
            size="xs"
            value={viewMode}
            onValueChange={(next) => {
              if (next === 'graph' || next === 'table') setViewMode(next);
            }}
            data-testid="graph-view-toggle"
          >
            <SegmentedControlItem value="graph">
              <Icon icon={Flow} size={12} />
              <span>Graph</span>
            </SegmentedControlItem>
            <SegmentedControlItem value="table">
              <Icon icon={DataTable} size={12} />
              <span>Table</span>
            </SegmentedControlItem>
          </SegmentedControl>
        </div>
      </div>

      {/* View Mode: Table */}
      {viewMode === 'table' ? (
        <div className="overflow-x-auto" data-testid="graph-table-view">
          <table className="w-full text-start border-collapse">
            <thead>
              <tr className="border-b border-hair bg-well">
                <th className="px-4 py-2.5 text-start type-label-sm text-text-2">Opportunity</th>
                <th className="px-4 py-2.5 text-start type-label-sm text-text-2">Kind</th>
                <th className="px-4 py-2.5 text-start type-label-sm text-text-2">Matched signals</th>
                <th className="px-4 py-2.5 text-start type-label-sm text-text-2">Sources</th>
                <th className="px-4 py-2.5 text-start type-label-sm text-text-2">Value</th>
                <th className="px-4 py-2.5 text-end type-label-sm text-text-2">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-hair">
              {tableRows.map(({ oppNode, opp, entityLabels, sourceLabels }) => (
                <tr
                  key={oppNode.id}
                  className={
                    selectedNodeId === oppNode.id ? 'bg-selected' : 'hover:bg-hover'
                  }
                >
                  <td className="px-4 py-3">
                    <div className="type-label text-text-1">{oppNode.label}</div>
                    {opp && (
                      <div className="type-body-sm text-text-3">{opp.organization}</div>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    {oppNode.kind && (
                      <Badge kind={CATEGORY_KIND[oppNode.kind]} size="sm">
                        {CATEGORY_LABELS[oppNode.kind]}
                      </Badge>
                    )}
                  </td>
                  <td className="px-4 py-3 type-body-sm text-text-2">
                    {entityLabels.join(', ') || 'Profile match'}
                  </td>
                  <td className="px-4 py-3 type-body-sm text-text-2">
                    {sourceLabels.join(', ') || 'Connected profile'}
                  </td>
                  <td className="px-4 py-3 type-label text-text-1 data">
                    {oppNode.valueDisplay ?? ''}
                  </td>
                  <td className="px-4 py-3 text-end">
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => onSelectNode(oppNode)}
                    >
                      Inspect
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <>
          {/* Desktop / Tablet 3-Column Constellation SVG */}
          <div className="hidden md:block p-4 sm:p-5">
            <svg
              viewBox={`0 0 ${SVG_WIDTH} ${layout.totalHeight}`}
              role="group"
              aria-label="Interactive Builder to Opportunity constellation graph"
              className="sq-graph-svg"
              data-testid="builder-graph-svg"
              onMouseLeave={() => setHoveredNodeId(null)}
            >
              {/* Subtle vertical column guide hairlines */}
              <line
                x1={276}
                y1={36}
                x2={276}
                y2={layout.totalHeight - 16}
                strokeWidth={1}
                strokeDasharray="2 4"
                className="stroke-hair"
              />
              <line
                x1={650}
                y1={36}
                x2={650}
                y2={layout.totalHeight - 16}
                strokeWidth={1}
                strokeDasharray="2 4"
                className="stroke-hair"
              />

              {/* Column Headings (Sentence case per Quartz rules) */}
              <text x={COL_CONFIG.source.x} y={HEADER_Y} className="fill-text-3 type-label-sm">
                Your sources
              </text>
              <text x={COL_CONFIG.entity.x} y={HEADER_Y} className="fill-text-3 type-label-sm">
                Startups, projects &amp; stack
              </text>
              <text
                x={COL_CONFIG.opportunity.x}
                y={HEADER_Y}
                className="fill-text-3 type-label-sm"
              >
                Verified opportunities
              </text>

              {/* Edges layer */}
              <g aria-hidden="true">
                {graph.edges.map((edge) => {
                  const fromPos = layout.positioned.get(edge.from);
                  const toPos = layout.positioned.get(edge.to);
                  if (!fromPos || !toPos) return null;

                  const x1 = fromPos.rightX;
                  const y1 = fromPos.cy;
                  const x2 = toPos.leftX;
                  const y2 = toPos.cy;
                  const mx = (x1 + x2) / 2;
                  const pathD = `M ${x1} ${y1} C ${mx} ${y1}, ${mx} ${y2}, ${x2} ${y2}`;

                  const isHighlighted = activeEdgeSet ? activeEdgeSet.has(edge.id) : false;
                  const isDimmed = activeEdgeSet !== null && !isHighlighted;
                  const targetNode = nodeById.get(edge.to);
                  const edgeKind = targetNode?.quartzKind;

                  return (
                    <path
                      key={edge.id}
                      d={pathD}
                      data-kind={isHighlighted && edgeKind ? edgeKind : undefined}
                      strokeWidth={isHighlighted ? 2 : 1.25}
                      className={
                        isHighlighted
                          ? edgeKind
                            ? 'sq-graph-edge stroke-accent-line opacity-100'
                            : 'sq-graph-edge stroke-strong opacity-100'
                          : isDimmed
                            ? 'sq-graph-edge stroke-hair opacity-20'
                            : 'sq-graph-edge stroke-hair opacity-80'
                      }
                    />
                  );
                })}
              </g>

              {/* Column 1: Sources */}
              {graph.sources.map((node, rowIdx) => {
                const pos = layout.positioned.get(node.id);
                if (!pos) return null;
                const isSelected = selectedNodeId === node.id;
                const isDimmed = activeNodeSet !== null && !activeNodeSet.has(node.id);
                return (
                  <g
                    key={node.id}
                    ref={(el) => {
                      if (el) nodeRefs.current.set(node.id, el);
                      else nodeRefs.current.delete(node.id);
                    }}
                    role="button"
                    tabIndex={firstFocusableId === node.id ? 0 : -1}
                    aria-pressed={isSelected}
                    aria-label={`Source: ${node.label} ${node.sublabel ?? ''}`}
                    data-testid={`graph-node-${node.id}`}
                    className={
                      isDimmed ? 'sq-graph-interactive opacity-25' : 'sq-graph-interactive'
                    }
                    onMouseEnter={() => setHoveredNodeId(node.id)}
                    onClick={() => onSelectNode(isSelected ? null : node)}
                    onKeyDown={(e) => handleNodeKeyDown(e, 0, rowIdx, node)}
                  >
                    <rect
                      x={pos.x}
                      y={pos.y}
                      width={pos.width}
                      height={pos.height}
                      rx={6}
                      strokeWidth={isSelected ? 1.5 : 1}
                      className={
                        isSelected
                          ? 'fill-selected stroke-ink'
                          : 'fill-page stroke-frame'
                      }
                    />
                    <text
                      x={pos.x + 12}
                      y={pos.y + 22}
                      className="fill-text-1 type-label"
                    >
                      {truncateText(node.label, 22)}
                    </text>
                    <text
                      x={pos.x + 12}
                      y={pos.y + 40}
                      className="fill-text-3 type-label-sm"
                    >
                      {truncateText(node.sublabel ?? '', 24)}
                    </text>
                  </g>
                );
              })}

              {/* Column 2: Startups, Projects & Stack */}
              {graph.entities.map((node, rowIdx) => {
                const pos = layout.positioned.get(node.id);
                if (!pos) return null;
                const isSelected = selectedNodeId === node.id;
                const isDimmed = activeNodeSet !== null && !activeNodeSet.has(node.id);
                const prefix = entityTypeTag(node.entityType);
                return (
                  <g
                    key={node.id}
                    ref={(el) => {
                      if (el) nodeRefs.current.set(node.id, el);
                      else nodeRefs.current.delete(node.id);
                    }}
                    role="button"
                    tabIndex={firstFocusableId === node.id ? 0 : -1}
                    aria-pressed={isSelected}
                    aria-label={`${prefix}: ${node.label}`}
                    data-testid={`graph-node-${node.id}`}
                    className={
                      isDimmed ? 'sq-graph-interactive opacity-25' : 'sq-graph-interactive'
                    }
                    onMouseEnter={() => setHoveredNodeId(node.id)}
                    onClick={() => onSelectNode(isSelected ? null : node)}
                    onKeyDown={(e) => handleNodeKeyDown(e, 1, rowIdx, node)}
                  >
                    <rect
                      x={pos.x}
                      y={pos.y}
                      width={pos.width}
                      height={pos.height}
                      rx={6}
                      strokeWidth={isSelected ? 1.5 : 1}
                      className={
                        isSelected
                          ? 'fill-selected stroke-ink'
                          : 'fill-page stroke-frame'
                      }
                    />
                    <text
                      x={pos.x + 12}
                      y={pos.y + 20}
                      className="fill-text-1 type-label"
                    >
                      {truncateText(node.label, 29)}
                    </text>
                    <text
                      x={pos.x + 12}
                      y={pos.y + 37}
                      className="fill-text-3 type-label-sm"
                    >
                      {truncateText(
                        node.sublabel ? `${prefix} / ${node.sublabel}` : prefix,
                        33
                      )}
                    </text>
                  </g>
                );
              })}

              {/* Column 3: Verified Opportunities */}
              {graph.opportunities.map((node, rowIdx) => {
                const pos = layout.positioned.get(node.id);
                if (!pos) return null;
                const isSelected = selectedNodeId === node.id;
                const isDimmed = activeNodeSet !== null && !activeNodeSet.has(node.id);
                const isUrgent =
                  !node.isRolling && node.daysLeft !== null && node.daysLeft !== undefined && node.daysLeft <= 7;
                const deadlineTag = node.isRolling
                  ? 'Rolling'
                  : node.daysLeft !== null && node.daysLeft !== undefined
                    ? `${node.daysLeft}d left`
                    : 'Open';
                const metaLine = [
                  node.valueDisplay,
                  deadlineTag,
                  node.matchScore ? `${node.matchScore}%` : null,
                ]
                  .filter(Boolean)
                  .join(' / ');

                return (
                  <g
                    key={node.id}
                    ref={(el) => {
                      if (el) nodeRefs.current.set(node.id, el);
                      else nodeRefs.current.delete(node.id);
                    }}
                    data-kind={node.quartzKind}
                    role="button"
                    tabIndex={firstFocusableId === node.id ? 0 : -1}
                    aria-pressed={isSelected}
                    aria-label={`Opportunity: ${node.label}, ${metaLine}`}
                    data-testid={`graph-node-${node.id}`}
                    data-opportunity-node={node.opportunityId}
                    className={
                      isDimmed ? 'sq-graph-interactive opacity-25' : 'sq-graph-interactive'
                    }
                    onMouseEnter={() => setHoveredNodeId(node.id)}
                    onClick={() => onSelectNode(isSelected ? null : node)}
                    onKeyDown={(e) => handleNodeKeyDown(e, 2, rowIdx, node)}
                  >
                    <rect
                      x={pos.x}
                      y={pos.y}
                      width={pos.width}
                      height={pos.height}
                      rx={6}
                      strokeWidth={isSelected ? 1.5 : 1}
                      className={
                        isSelected
                          ? 'fill-accent-wash stroke-accent-line'
                          : 'fill-page stroke-frame'
                      }
                    />
                    {/* Crisp 3px left kind accent bar */}
                    <rect
                      x={pos.x + 1}
                      y={pos.y + 6}
                      width={3}
                      height={pos.height - 12}
                      rx={1.5}
                      className="fill-accent-line"
                    />
                    <text
                      x={pos.x + 14}
                      y={pos.y + 21}
                      className="fill-text-1 type-label"
                    >
                      {truncateText(node.label, 25)}
                    </text>
                    <text
                      x={pos.x + 14}
                      y={pos.y + 39}
                      data-status={isUrgent ? 'warn' : undefined}
                      className={isUrgent ? 'fill-warn-text type-label-sm data' : 'fill-text-2 type-label-sm data'}
                    >
                      {truncateText(metaLine, 29)}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>

          {/* Mobile (< 768px) Vertical Interactive Flow Map — zero horizontal overflow */}
          <div className="md:hidden divide-y divide-hair" data-testid="builder-graph-mobile">
            <div className="p-4 space-y-2">
              <div className="type-label-sm text-text-3">01 / Your sources</div>
              <ChipGroup>
                {graph.sources.map((node) => (
                  <Chip
                    key={node.id}
                    size="sm"
                    pressed={selectedNodeId === node.id}
                    onPressedChange={() =>
                      onSelectNode(selectedNodeId === node.id ? null : node)
                    }
                  >
                    <span>{node.label}</span>
                    {node.sublabel && <span className="text-text-3">{node.sublabel}</span>}
                  </Chip>
                ))}
              </ChipGroup>
            </div>

            <div className="p-4 space-y-2">
              <div className="type-label-sm text-text-3">02 / Startups, projects &amp; stack</div>
              <ChipGroup>
                {graph.entities.map((node) => (
                  <Chip
                    key={node.id}
                    size="sm"
                    pressed={selectedNodeId === node.id}
                    onPressedChange={() =>
                      onSelectNode(selectedNodeId === node.id ? null : node)
                    }
                  >
                    <span>{node.label}</span>
                    <span className="text-text-3">{entityTypeTag(node.entityType)}</span>
                  </Chip>
                ))}
              </ChipGroup>
            </div>

            <div className="p-4 space-y-2">
              <div className="type-label-sm text-text-3">03 / Verified opportunities</div>
              <div className="space-y-2">
                {graph.opportunities.map((node) => {
                  const isSelected = selectedNodeId === node.id;
                  return (
                    <Button
                      key={node.id}
                      variant="secondary"
                      size="sm"
                      pressed={isSelected}
                      kind={node.quartzKind}
                      className="w-full justify-between"
                      onPressedChange={() => onSelectNode(isSelected ? null : node)}
                    >
                      <span className="truncate">{node.label}</span>
                      <span className="type-label-sm data shrink-0">
                        {node.valueDisplay ?? ''}
                      </span>
                    </Button>
                  );
                })}
              </div>
            </div>
          </div>
        </>
      )}

      {/* Inline Node Action Dock (Pure Conversational Deep Dive directly under graph) */}
      {selectedOpportunity && (
        <div
          className="t-panel-slide border-t border-hair bg-well px-4 py-4 sm:px-5"
          data-open="true"
          data-testid="graph-node-action-dock"
        >
          <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
            <div className="flex min-w-0 items-start gap-3">
              <OrgLogoBadge
                brand={selectedOpportunity.brand}
                organization={selectedOpportunity.organization}
                size="md"
              />
              <div className="min-w-0 space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="type-label-sm text-text-2">
                    {selectedOpportunity.organization}
                  </span>
                  <Badge kind={CATEGORY_KIND[selectedOpportunity.category]} size="sm">
                    {CATEGORY_LABELS[selectedOpportunity.category]}
                  </Badge>
                  <span className="type-label-sm text-text-1 data">
                    {selectedOpportunity.valueDisplay}
                  </span>
                  <span
                    data-status={
                      formatDeadlineSummary(selectedOpportunity).tone === 'amber'
                        ? 'warn'
                        : undefined
                    }
                    className={
                      formatDeadlineSummary(selectedOpportunity).tone === 'amber'
                        ? 'type-label-sm text-warn-text data'
                        : 'type-label-sm text-text-2 data'
                    }
                  >
                    {formatDeadlineSummary(selectedOpportunity).text}
                  </span>
                  <span className="type-label-sm text-text-3 data">
                    {selectedOpportunity.matchScore}% match
                  </span>
                </div>

                <h3 className="type-heading-xs text-text-1">{selectedOpportunity.title}</h3>
                <p className="type-body text-text-2">{selectedOpportunity.whyItFits}</p>

                {selectedOpportunity.eligibilityPills.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {selectedOpportunity.eligibilityPills.map((pill) => (
                      <Badge key={pill} variant="outline" size="sm">
                        {pill}
                      </Badge>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {isSafeExternalHttpsUrl(selectedOpportunity.officialUrl) && (
                <Button
                  variant="secondary"
                  size="sm"
                  nativeButton={false}
                  role="link"
                  data-testid="dock-apply-link"
                  render={
                    <a
                      href={selectedOpportunity.officialUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                    />
                  }
                >
                  <Icon icon={Launch} size={12} />
                  <span>Open {selectedOpportunity.organization} application</span>
                </Button>
              )}

              <Button
                variant="secondary"
                size="sm"
                onClick={() => onPrepInChat(selectedOpportunity)}
                data-testid="dock-prep-in-chat"
              >
                <Icon icon={MagicWand} size={12} />
                <span>{selectedOpportunity.hasPrepBrief ? 'Open prep' : 'Fast Prep (11 cr)'}</span>
              </Button>

              {onWatchOpportunity && (
                <Button
                  variant={isWatched?.(selectedOpportunity) ? 'secondary' : 'ghost'}
                  size="sm"
                  pressed={Boolean(isWatched?.(selectedOpportunity))}
                  pending={watchingOppId === selectedOpportunity.id}
                  pendingLabel="Watching..."
                  onClick={() => {
                    void onWatchOpportunity(selectedOpportunity);
                  }}
                  data-testid="dock-watch-button"
                >
                  <Icon icon={Notification} size={12} />
                  <span>{isWatched?.(selectedOpportunity) ? 'Watching' : 'Watch portal'}</span>
                </Button>
              )}

              <Button
                variant="ghost"
                size="sm"
                pressed={selectedOpportunity.saved}
                onPressedChange={() => {
                  void onToggleSave(selectedOpportunity);
                }}
                data-testid="dock-save-button"
              >
                <Icon icon={Bookmark} size={12} />
                <span>{selectedOpportunity.saved ? 'Saved' : 'Save'}</span>
              </Button>

              <Button
                variant="ghost"
                size="sm"
                pressed={selectedOpportunity.applied}
                onPressedChange={() => {
                  void onToggleApplied(selectedOpportunity);
                }}
                data-testid="dock-apply-toggle"
              >
                <Icon icon={CheckCircle} size={12} />
                <span>{selectedOpportunity.applied ? 'Applied' : 'Mark applied'}</span>
              </Button>

              <Button
                variant="ghost"
                size="icon-sm"
                aria-label="Close opportunity dock"
                onClick={() => onSelectNode(null)}
              >
                <Icon icon={Close} size={12} />
              </Button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
