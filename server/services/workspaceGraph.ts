import crypto from 'node:crypto';
import {
  CATEGORY_QUARTZ_KIND,
  classifySourceKind,
  computeDaysLeft,
  CONTEXT_BILLING_URL,
  LOW_CREDIT_WARNING_THRESHOLD,
  MAX_MONITORS,
  OPPORTUNITY_CATEGORIES,
  type BuilderProfileDTO,
  type DeadlineBucketKey,
  type ExtractedStartupDTO,
  type FundingTimelineDTO,
  type MonitorDTO,
  type OpportunityCardDTO,
  type OpportunityCategory,
  type ProfileSourceDTO,
  type ReadinessAuditDTO,
  type ShareCardDTO,
  type TimelineBucketDTO,
  type TimelineTickDTO,
  type UpgradeNudgeDTO,
  type UsageDTO,
  type WorkspaceGraphCategoryTotalDTO,
  type WorkspaceGraphDTO,
  type WorkspaceGraphEdgeDTO,
  type WorkspaceGraphNodeDTO,
} from '../../shared/types.js';

const MAX_GRAPH_SOURCES = 5;
const MAX_GRAPH_ENTITIES = 7;
const MAX_GRAPH_OPPORTUNITIES = 9;

function slugifyId(raw: string): string {
  return (
    raw
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 32) || 'node'
  );
}

function shortHash(raw: string): string {
  return crypto.createHash('sha256').update(raw).digest('hex').slice(0, 8);
}

function isOpportunityActive(opp: OpportunityCardDTO, nowUtc: Date): boolean {
  if (opp.hidden) return false;
  if (opp.isRolling) {
    if (!opp.deadlineIso) return true;
    const days = computeDaysLeft(opp.deadlineIso, nowUtc);
    return days === null || days >= 0;
  }
  const days = opp.deadlineIso ? computeDaysLeft(opp.deadlineIso, nowUtc) : opp.daysLeft;
  return days !== null && days >= 0;
}

function computeEffectiveDaysLeft(opp: OpportunityCardDTO, nowUtc: Date): number | null {
  if (opp.deadlineIso) {
    return computeDaysLeft(opp.deadlineIso, nowUtc);
  }
  return opp.daysLeft;
}

function formatSourceLabel(source: ProfileSourceDTO): string {
  switch (source.kind) {
    case 'github':
      return 'GitHub';
    case 'x':
      return 'X / Twitter';
    case 'linkedin':
      return 'LinkedIn';
    case 'startup':
      return 'Startup Site';
    case 'portfolio':
      return 'Portfolio';
    case 'resume':
      return 'Resume';
    default:
      return source.title || 'Web Source';
  }
}

function formatSourceSublabel(source: ProfileSourceDTO): string {
  if (source.kind === 'resume') {
    return source.title || source.handle || 'Uploaded Resume';
  }
  if (source.kind === 'github' || source.kind === 'x') {
    return source.handle.startsWith('@') ? source.handle : `@${source.handle}`;
  }
  if (source.kind === 'linkedin') {
    return source.handle.startsWith('in/') ? source.handle : `in/${source.handle}`;
  }
  try {
    return new URL(source.url).hostname.replace(/^www\./, '');
  } catch {
    return source.handle || source.url;
  }
}

function buildCategoryTotals(
  activeOpps: OpportunityCardDTO[]
): { totals: WorkspaceGraphCategoryTotalDTO[]; totalValueUsd: number } {
  const byCat = new Map<OpportunityCategory, { count: number; valueUsd: number }>();
  for (const cat of OPPORTUNITY_CATEGORIES) {
    byCat.set(cat, { count: 0, valueUsd: 0 });
  }

  let totalValueUsd = 0;
  for (const opp of activeOpps) {
    const entry = byCat.get(opp.category);
    if (entry) {
      entry.count += 1;
      entry.valueUsd += opp.valueUsd;
    }
    totalValueUsd += opp.valueUsd;
  }

  const totals: WorkspaceGraphCategoryTotalDTO[] = [];
  for (const cat of OPPORTUNITY_CATEGORIES) {
    const entry = byCat.get(cat)!;
    if (entry.count === 0) continue;
    const percentage =
      totalValueUsd > 0
        ? Math.round((entry.valueUsd / totalValueUsd) * 1000) / 10
        : Math.round((entry.count / Math.max(1, activeOpps.length)) * 1000) / 10;
    totals.push({
      category: cat,
      quartzKind: CATEGORY_QUARTZ_KIND[cat],
      count: entry.count,
      valueUsd: entry.valueUsd,
      percentage,
    });
  }

  totals.sort((a, b) => b.valueUsd - a.valueUsd || b.count - a.count);
  return { totals, totalValueUsd };
}

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9.+#\s/-]+/g, ' ')
    .split(/[\s/]+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2);
}

interface EntityRecord {
  node: WorkspaceGraphNodeDTO;
  sourceUrls: string[];
  preferredSourceKinds: Set<string>;
  keywords: Set<string>;
  priority: number;
}

function scoreEntityToOpportunity(
  entity: EntityRecord,
  opp: OpportunityCardDTO
): { weight: number; reason: string } {
  const haystack = [
    opp.title,
    opp.organization,
    opp.whyItFits,
    opp.eligibilityPills.join(' '),
    opp.category.replace('_', ' '),
  ]
    .join(' ')
    .toLowerCase();

  let overlap = 0;
  const matchedTerms: string[] = [];

  for (const kw of entity.keywords) {
    if (kw.length < 2) continue;
    if (haystack.includes(kw)) {
      overlap += kw.length >= 5 ? 2 : 1;
      if (matchedTerms.length < 2) matchedTerms.push(kw);
    }
  }

  // Category synergy boosts for startups and open-source projects
  if (entity.node.entityType === 'startup') {
    if (
      opp.category === 'startup_credits' ||
      opp.category === 'grant' ||
      opp.category === 'dev_perks'
    ) {
      overlap += 2;
    } else if (
      opp.category === 'fellowship' ||
      opp.category === 'hackathon' ||
      opp.category === 'travel_grant'
    ) {
      overlap += 1;
    }
  } else if (entity.node.entityType === 'project') {
    if (
      opp.category === 'grant' ||
      opp.category === 'bounty' ||
      opp.category === 'hackathon' ||
      opp.category === 'travel_grant'
    ) {
      overlap += 1.5;
    }
  }

  if (overlap <= 0) {
    return { weight: 0, reason: '' };
  }

  const normalizedWeight = Math.min(
    1,
    Math.round((0.45 + Math.min(overlap, 6) * 0.09) * 100) / 100
  );
  const entityLabel = entity.node.label;
  let reason: string;
  if (entity.node.entityType === 'startup') {
    reason = `Fits ${entityLabel} venture focus`;
  } else if (entity.node.entityType === 'project') {
    reason = `Proven by ${entityLabel}`;
  } else if (entity.node.entityType === 'skill') {
    reason = `Matches ${entityLabel} stack`;
  } else {
    reason = `Aligns with ${entityLabel}`;
  }

  return { weight: normalizedWeight, reason };
}

/**
 * Deterministically builds the 3-column Builder-to-Opportunity SVG Graph DTO.
 * Defensively filters out hidden, expired, or undated non-rolling opportunities,
 * guarantees every edge references valid nodes, and computes exact category totals.
 */
export function buildWorkspaceGraph(
  profile: BuilderProfileDTO | null,
  opportunities: OpportunityCardDTO[],
  nowUtc: Date = new Date()
): WorkspaceGraphDTO {
  const activeOpps = opportunities.filter((opp) => isOpportunityActive(opp, nowUtc));
  const { totals: totalsByCategory, totalValueUsd } = buildCategoryTotals(activeOpps);

  // 1. Sources column (up to 5, including `resume` when uploaded)
  const rawSources: ProfileSourceDTO[] =
    profile?.sources && profile.sources.length > 0
      ? profile.sources.slice(0, MAX_GRAPH_SOURCES)
      : profile?.profileUrl
        ? [
            {
              url: profile.profileUrl,
              kind: classifySourceKind(profile.profileUrl),
              handle: profile.handle || 'builder',
              title: profile.handle || 'Primary Profile',
              summary: profile.bio || '',
              signalCount:
                (profile.skills?.length ?? 0) +
                (profile.projects?.length ?? 0) +
                (profile.startups?.length ?? 0),
              scrapedAt: profile.scannedAt,
              status: 'ok',
            },
          ]
        : [];

  const sourceNodes: WorkspaceGraphNodeDTO[] = rawSources.map((src) => ({
    id: `src_${src.kind}_${shortHash(src.url)}`,
    column: 'source',
    sourceKind: src.kind,
    label: formatSourceLabel(src),
    sublabel: formatSourceSublabel(src),
    url: src.kind === 'resume' ? undefined : src.url,
    signalCount: src.signalCount,
  }));

  const sourceNodeByUrl = new Map<string, WorkspaceGraphNodeDTO>();
  const sourceNodeByKind = new Map<string, WorkspaceGraphNodeDTO>();
  for (const s of sourceNodes) {
    if (s.url) sourceNodeByUrl.set(s.url.replace(/\/+$/, '').toLowerCase(), s);
    if (s.sourceKind && !sourceNodeByKind.has(s.sourceKind)) {
      sourceNodeByKind.set(s.sourceKind, s);
    }
  }

  // 2. Entities column (up to 7: Startups -> Projects -> Matched Skills -> Domains)
  const entityRecords: EntityRecord[] = [];
  const seenEntityLabels = new Set<string>();

  const pushEntity = (record: EntityRecord): void => {
    const norm = record.node.label.trim().toLowerCase();
    if (!norm || seenEntityLabels.has(norm) || entityRecords.length >= MAX_GRAPH_ENTITIES) {
      return;
    }
    seenEntityLabels.add(norm);
    entityRecords.push(record);
  };

  // 2a. Startups (up to 3)
  const startups: ExtractedStartupDTO[] = profile?.startups ?? [];
  for (const st of startups.slice(0, 3)) {
    const kws = new Set<string>([
      ...tokenize(st.name),
      ...tokenize(st.oneLiner),
      ...st.domains.flatMap((d) => tokenize(d)),
    ]);
    pushEntity({
      node: {
        id: `ent_startup_${slugifyId(st.name)}_${shortHash(st.id || st.name)}`,
        column: 'entity',
        entityType: 'startup',
        label: st.name,
        sublabel: `${st.role}${st.domains[0] ? ` · ${st.domains[0]}` : ''}`,
        url: st.url ?? undefined,
      },
      sourceUrls: st.sourceUrl ? [st.sourceUrl] : [],
      preferredSourceKinds: new Set(['startup', 'x', 'linkedin', 'portfolio', 'github', 'resume']),
      keywords: kws,
      priority: 100,
    });
  }

  // 2b. Flagship Projects (up to 2)
  for (const proj of (profile?.projects ?? []).slice(0, 2)) {
    const shortName = proj.includes('/') ? proj.split('/').slice(-1)[0] : proj;
    pushEntity({
      node: {
        id: `ent_project_${slugifyId(shortName)}_${shortHash(proj)}`,
        column: 'entity',
        entityType: 'project',
        label: shortName,
        sublabel: proj,
      },
      sourceUrls: [],
      preferredSourceKinds: new Set(['github', 'portfolio', 'resume']),
      keywords: new Set([...tokenize(proj), ...tokenize(shortName.replace(/-/g, ' '))]),
      priority: 85,
    });
  }

  // 2c. Skills ranked by overlap with active opportunities
  const oppCombinedText = activeOpps
    .map((o) => `${o.title} ${o.whyItFits} ${o.eligibilityPills.join(' ')}`)
    .join(' ')
    .toLowerCase();

  const rankedSkills = [...(profile?.skills ?? [])].sort((a, b) => {
    const aHit = oppCombinedText.includes(a.toLowerCase()) ? 1 : 0;
    const bHit = oppCombinedText.includes(b.toLowerCase()) ? 1 : 0;
    return bHit - aHit;
  });

  for (const skill of rankedSkills) {
    if (entityRecords.length >= MAX_GRAPH_ENTITIES - 1) break;
    pushEntity({
      node: {
        id: `ent_skill_${slugifyId(skill)}_${shortHash(skill.toLowerCase())}`,
        column: 'entity',
        entityType: 'skill',
        label: skill,
        sublabel: 'Core Stack',
      },
      sourceUrls: [],
      preferredSourceKinds: new Set(['github', 'resume', 'portfolio', 'linkedin', 'x']),
      keywords: new Set([skill.toLowerCase(), ...tokenize(skill)]),
      priority: 70,
    });
  }

  // 2d. Fill remaining slots with top Domains
  for (const domain of profile?.domains ?? []) {
    if (entityRecords.length >= MAX_GRAPH_ENTITIES) break;
    pushEntity({
      node: {
        id: `ent_domain_${slugifyId(domain)}_${shortHash(domain.toLowerCase())}`,
        column: 'entity',
        entityType: 'domain',
        label: domain,
        sublabel: 'Domain Focus',
      },
      sourceUrls: [],
      preferredSourceKinds: new Set(['x', 'linkedin', 'resume', 'portfolio', 'github']),
      keywords: new Set([domain.toLowerCase(), ...tokenize(domain)]),
      priority: 60,
    });
  }

  const entityNodes = entityRecords.map((r) => r.node);

  // 3. Opportunities column (top 9 sorted by matchScore desc, then soonest deadline)
  const rankedOpps = [...activeOpps]
    .sort((a, b) => {
      if (b.matchScore !== a.matchScore) return b.matchScore - a.matchScore;
      const da = computeEffectiveDaysLeft(a, nowUtc);
      const db = computeEffectiveDaysLeft(b, nowUtc);
      if (da === null && db === null) return b.valueUsd - a.valueUsd;
      if (da === null) return 1;
      if (db === null) return -1;
      return da - db;
    })
    .slice(0, MAX_GRAPH_OPPORTUNITIES);

  const oppNodes: WorkspaceGraphNodeDTO[] = rankedOpps.map((opp) => {
    const daysLeft = computeEffectiveDaysLeft(opp, nowUtc);
    return {
      id: `node_${opp.id}`,
      column: 'opportunity',
      label: opp.title,
      sublabel: opp.organization,
      kind: opp.category,
      quartzKind: CATEGORY_QUARTZ_KIND[opp.category],
      opportunityId: opp.id,
      valueDisplay: opp.valueDisplay,
      valueUsd: opp.valueUsd,
      matchScore: opp.matchScore,
      daysLeft,
      isRolling: opp.isRolling,
      officialUrl: opp.officialUrl,
    };
  });

  // 4. Deterministic edges
  const edges: WorkspaceGraphEdgeDTO[] = [];
  const seenEdgeKey = new Set<string>();
  const addEdge = (from: string, to: string, reason: string, weight: number): void => {
    const key = `${from}->${to}`;
    if (seenEdgeKey.has(key)) return;
    seenEdgeKey.add(key);
    edges.push({
      id: `edge_${shortHash(key)}`,
      from,
      to,
      reason,
      weight: Math.max(0.1, Math.min(1, Math.round(weight * 100) / 100)),
    });
  };

  // 4a. Source -> Entity edges
  const sourceOutgoingCount = new Map<string, number>();
  for (const s of sourceNodes) sourceOutgoingCount.set(s.id, 0);

  if (sourceNodes.length > 0 && entityRecords.length > 0) {
    for (const rec of entityRecords) {
      let linked = false;
      for (const sUrl of rec.sourceUrls) {
        const matchedSource = sourceNodeByUrl.get(sUrl.replace(/\/+$/, '').toLowerCase());
        if (matchedSource) {
          addEdge(
            matchedSource.id,
            rec.node.id,
            `Extracted from ${matchedSource.label}`,
            0.92
          );
          sourceOutgoingCount.set(
            matchedSource.id,
            (sourceOutgoingCount.get(matchedSource.id) ?? 0) + 1
          );
          linked = true;
        }
      }

      if (!linked) {
        for (const kind of rec.preferredSourceKinds) {
          const matchedSource = sourceNodeByKind.get(kind);
          if (matchedSource) {
            addEdge(
              matchedSource.id,
              rec.node.id,
              `Detected on ${matchedSource.label}`,
              0.78
            );
            sourceOutgoingCount.set(
              matchedSource.id,
              (sourceOutgoingCount.get(matchedSource.id) ?? 0) + 1
            );
            linked = true;
            break;
          }
        }
      }

      if (!linked) {
        const primary = sourceNodes[0];
        addEdge(primary.id, rec.node.id, `Detected on ${primary.label}`, 0.7);
        sourceOutgoingCount.set(primary.id, (sourceOutgoingCount.get(primary.id) ?? 0) + 1);
      }
    }

    // Guarantee every source connects to at least 1 entity so no source (including Resume) is orphaned
    for (let idx = 0; idx < sourceNodes.length; idx += 1) {
      const src = sourceNodes[idx];
      if ((sourceOutgoingCount.get(src.id) ?? 0) === 0) {
        const targetEntity = entityRecords[idx % entityRecords.length];
        addEdge(src.id, targetEntity.node.id, `Corroborated by ${src.label}`, 0.65);
      }
    }
  }

  // 4b. Entity -> Opportunity edges
  if (entityRecords.length > 0 && oppNodes.length > 0) {
    for (let i = 0; i < rankedOpps.length; i += 1) {
      const opp = rankedOpps[i];
      const oppNode = oppNodes[i];

      const scored = entityRecords
        .map((rec) => ({
          rec,
          ...scoreEntityToOpportunity(rec, opp),
        }))
        .filter((s) => s.weight > 0)
        .sort((a, b) => b.weight - a.weight || b.rec.priority - a.rec.priority);

      const chosen = scored.slice(0, 2);
      if (chosen.length > 0) {
        for (const match of chosen) {
          addEdge(match.rec.node.id, oppNode.id, match.reason, match.weight);
        }
      } else {
        const fallback = entityRecords[0];
        addEdge(
          fallback.node.id,
          oppNode.id,
          `Matched to ${fallback.node.label}`,
          0.55
        );
      }
    }
  }

  const nodes: WorkspaceGraphNodeDTO[] = [...sourceNodes, ...entityNodes, ...oppNodes];
  return {
    nodes,
    edges,
    sources: sourceNodes,
    entities: entityNodes,
    opportunities: oppNodes,
    totalsByCategory,
    totalMatchedValueUsd: totalValueUsd,
  };
}

function classifyDeadlineBucket(
  daysLeft: number | null,
  isRolling: boolean
): { bucket: DeadlineBucketKey; axisPositionPct: number } {
  if (daysLeft === null) {
    return { bucket: 'rolling', axisPositionPct: 94 };
  }
  if (daysLeft <= 7) {
    const pct = 6 + (Math.max(0, daysLeft) / 7) * 20; // 6..26
    return { bucket: 'urgent_7d', axisPositionPct: Math.round(pct * 10) / 10 };
  }
  if (daysLeft <= 14) {
    const pct = 28 + ((daysLeft - 7) / 7) * 20; // 28..48
    return { bucket: 'two_weeks_14d', axisPositionPct: Math.round(pct * 10) / 10 };
  }
  if (daysLeft <= 30) {
    const pct = 50 + ((daysLeft - 14) / 16) * 24; // 50..74
    return { bucket: 'thirty_days_30d', axisPositionPct: Math.round(pct * 10) / 10 };
  }
  if (isRolling) {
    return { bucket: 'rolling', axisPositionPct: 94 };
  }
  const clamped = Math.min(daysLeft, 90);
  const pct = 76 + ((clamped - 30) / 60) * 12; // 76..88
  return { bucket: 'later', axisPositionPct: Math.round(pct * 10) / 10 };
}

/**
 * Deterministically builds the Funding Mix & 30-Day Deadline Urgency Timeline DTO.
 */
export function buildFundingTimeline(
  opportunities: OpportunityCardDTO[],
  nowUtc: Date = new Date()
): FundingTimelineDTO {
  const activeOpps = opportunities.filter((opp) => isOpportunityActive(opp, nowUtc));
  const { totals: byCategory, totalValueUsd } = buildCategoryTotals(activeOpps);

  const bucketMeta: Array<{ key: DeadlineBucketKey; label: string }> = [
    { key: 'urgent_7d', label: 'Closing <= 7d' },
    { key: 'two_weeks_14d', label: '8-14 days' },
    { key: 'thirty_days_30d', label: '15-30 days' },
    { key: 'later', label: '30+ days' },
    { key: 'rolling', label: 'Rolling' },
  ];

  const bucketMap = new Map<DeadlineBucketKey, TimelineBucketDTO>();
  for (const m of bucketMeta) {
    bucketMap.set(m.key, {
      key: m.key,
      label: m.label,
      count: 0,
      valueUsd: 0,
      opportunityIds: [],
    });
  }

  let urgentCount = 0;
  let rollingCount = 0;
  const ticks: TimelineTickDTO[] = [];

  for (const opp of activeOpps) {
    const daysLeft = computeEffectiveDaysLeft(opp, nowUtc);
    const { bucket, axisPositionPct } = classifyDeadlineBucket(daysLeft, opp.isRolling);
    const urgent = daysLeft !== null && daysLeft <= 7;
    if (urgent) urgentCount += 1;
    if (opp.isRolling || daysLeft === null) rollingCount += 1;

    const b = bucketMap.get(bucket)!;
    b.count += 1;
    b.valueUsd += opp.valueUsd;
    b.opportunityIds.push(opp.id);

    ticks.push({
      opportunityId: opp.id,
      title: opp.title,
      organization: opp.organization,
      category: opp.category,
      quartzKind: CATEGORY_QUARTZ_KIND[opp.category],
      valueDisplay: opp.valueDisplay,
      valueUsd: opp.valueUsd,
      deadlineIso: opp.deadlineIso,
      daysLeft,
      isRolling: opp.isRolling,
      urgent,
      bucket,
      axisPositionPct,
      officialUrl: opp.officialUrl,
    });
  }

  ticks.sort((a, b) => {
    if (a.daysLeft === null && b.daysLeft === null) return b.valueUsd - a.valueUsd;
    if (a.daysLeft === null) return 1;
    if (b.daysLeft === null) return -1;
    if (a.daysLeft !== b.daysLeft) return a.daysLeft - b.daysLeft;
    return b.valueUsd - a.valueUsd;
  });

  return {
    totalValueUsd,
    openCount: activeOpps.length,
    urgentCount,
    rollingCount,
    byCategory,
    buckets: bucketMeta.map((m) => bucketMap.get(m.key)!),
    ticks,
  };
}

/**
 * Deterministically builds the 0-credit Shareable Sidequest Card DTO.
 */
export function buildShareCardDTO(
  profile: BuilderProfileDTO | null,
  opportunities: OpportunityCardDTO[],
  readinessAudit: ReadinessAuditDTO,
  graph: WorkspaceGraphDTO,
  nowUtc: Date = new Date()
): ShareCardDTO {
  const active = opportunities.filter((opp) => isOpportunityActive(opp, nowUtc));
  const sorted = [...active].sort(
    (a, b) => b.matchScore - a.matchScore || b.valueUsd - a.valueUsd
  );

  return {
    handle: profile?.handle || 'builder',
    matchedCount: active.length,
    totalMatchedValueUsd: graph.totalMatchedValueUsd,
    readinessScore: readinessAudit.readinessScore,
    topMatchScore: sorted[0]?.matchScore ?? 0,
    topMatches: sorted.slice(0, 3).map((opp) => ({
      title: opp.title,
      organization: opp.organization,
      category: opp.category,
      valueDisplay: opp.valueDisplay,
      valueUsd: opp.valueUsd,
      matchScore: opp.matchScore,
    })),
    categoriesBreakdown: graph.totalsByCategory,
    attributionLine: 'Mapped with Sidequest · Powered by Context.dev',
  };
}

/**
 * Computes whether to surface the Contextual Upgrade Card (low credits or monitor limit).
 */
export function buildUpgradeNudgeDTO(
  usage: UsageDTO | null,
  monitors: MonitorDTO[]
): UpgradeNudgeDTO {
  const activeMonitors = monitors.filter((m) => m.active).length;
  const upgradeUrl = usage?.upgradeUrl || CONTEXT_BILLING_URL;

  if (usage && usage.creditsRemaining < LOW_CREDIT_WARNING_THRESHOLD) {
    return {
      shouldShow: true,
      reason: 'low_credits',
      creditsRemaining: usage.creditsRemaining,
      activeMonitors,
      maxMonitors: MAX_MONITORS,
      upgradeUrl,
    };
  }

  if (monitors.length >= MAX_MONITORS) {
    return {
      shouldShow: true,
      reason: 'monitor_limit',
      creditsRemaining: usage?.creditsRemaining ?? null,
      activeMonitors,
      maxMonitors: MAX_MONITORS,
      upgradeUrl,
    };
  }

  return {
    shouldShow: false,
    reason: null,
    creditsRemaining: usage?.creditsRemaining ?? null,
    activeMonitors,
    maxMonitors: MAX_MONITORS,
    upgradeUrl,
  };
}

/**
 * Generates contextual follow-up prompt chips for the conversational workspace composer.
 */
export function buildSuggestedPrompts(
  profile: BuilderProfileDTO | null,
  opportunities: OpportunityCardDTO[],
  timeline: FundingTimelineDTO
): string[] {
  const prompts: string[] = [];
  const sourceKinds = new Set((profile?.sources ?? []).map((s) => s.kind));

  if (!sourceKinds.has('x') || !sourceKinds.has('linkedin')) {
    prompts.push('Add my X or LinkedIn profile');
  }

  if (timeline.openCount > 0) {
    prompts.push('Only non-dilutive grants closing in 30 days');
  }

  const startupName = profile?.startups?.[0]?.name;
  if (startupName) {
    prompts.push(`Find cloud and AI credits for ${startupName}`);
  } else {
    prompts.push('Find GPU credits and compute perks');
  }

  const topOpp = opportunities.find((o) => !o.hidden);
  if (topOpp) {
    prompts.push(`Prep my application for ${topOpp.title}`);
  } else {
    prompts.push('Scan my GitHub profile for open grants');
  }

  return prompts.slice(0, 4);
}
