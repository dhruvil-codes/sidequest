import { useState } from 'react';
import { Badge } from '@/components/quartz/ui/badge';
import { Button } from '@/components/quartz/ui/button';
import {
  Panel,
  PanelAction,
  PanelBody,
  PanelFooter,
  PanelHeader,
  PanelTitle,
} from '@/components/quartz/ui/panel';
import { Stat, StatLabel, StatValue } from '@/components/quartz/ui/stat';
import { Status } from '@/components/quartz/ui/status';
import { Tabs, TabsList, TabsTrigger } from '@/components/quartz/ui/tabs';
import type { OpportunityCategory } from '../../../shared/types';
import { CATEGORY_KIND } from '../lib/categoryKind';
import { CATEGORY_LABELS } from '../lib/format';

type PreviewTab = 'for_you' | 'saved' | 'applied';

interface PreviewRow {
  metric: string;
  org: string;
  title: string;
  matchLine: string;
  category: OpportunityCategory;
  statusTag?: string;
}

const PREVIEW_DATA: Record<
  PreviewTab,
  {
    sublabel: string;
    rows: PreviewRow[];
  }
> = {
  for_you: {
    sublabel: 'Today',
    rows: [
      {
        metric: '$100k',
        org: 'Cloudflare',
        title: 'Startup Cloud & Workers Credits',
        matchLine: 'Matches your TypeScript & edge worker repos',
        category: 'startup_credits',
      },
      {
        metric: '$50k',
        org: 'Mozilla Builders',
        title: 'Open AI Tooling Micro-Grant',
        matchLine: 'Matches your open-source AI agent tooling',
        category: 'grant',
      },
      {
        metric: '$25k',
        org: 'Devpost AI Labs',
        title: 'Agentic Web Builders Sprint',
        matchLine: 'Solo builder track, closes in 6 days',
        category: 'hackathon',
      },
    ],
  },
  saved: {
    sublabel: 'Closing soon',
    rows: [
      {
        metric: '6d left',
        org: 'Devpost AI Labs',
        title: 'Agentic Web Builders Sprint',
        matchLine: 'Bookmarked, $25,000 cash + API credits',
        category: 'hackathon',
      },
      {
        metric: '11d left',
        org: 'Mozilla Builders',
        title: 'Open AI Tooling Micro-Grant',
        matchLine: 'Bookmarked, non-dilutive $50,000 grant',
        category: 'grant',
      },
      {
        metric: 'Rolling',
        org: 'Emergent Ventures',
        title: 'Independent Builder Fellowship',
        matchLine: 'Verified open, fast 2-week review',
        category: 'fellowship',
      },
    ],
  },
  applied: {
    sublabel: 'Active tracker',
    rows: [
      {
        metric: '$50k',
        org: 'Protocol Labs',
        title: 'Open Developer Infra Grant',
        matchLine: 'Submitted, prep brief exported',
        category: 'grant',
        statusTag: 'Submitted',
      },
      {
        metric: '$100k',
        org: 'Cloudflare',
        title: 'Startup Cloud & Workers Credits',
        matchLine: 'Drafting, 4 checklist items ready',
        category: 'startup_credits',
        statusTag: 'Drafting',
      },
      {
        metric: '$8k',
        org: 'Algora',
        title: 'Open-Source Runtime Bounty',
        matchLine: 'Interview, demo walkthrough scheduled',
        category: 'bounty',
        statusTag: 'Interview',
      },
    ],
  },
};

export function HeroShowcase({ ctaHref }: { ctaHref: string }) {
  const [activeTab, setActiveTab] = useState<PreviewTab>('for_you');
  const current = PREVIEW_DATA[activeTab];

  return (
    <Panel
      data-testid="hero-showcase"
      data-kind="run"
      className="mx-auto mt-12 max-w-3xl text-start"
    >
      <PanelHeader className="h-auto flex-wrap gap-y-1.5 py-2.5">
        <PanelTitle>Sidequest verified 9 open matches today</PanelTitle>
        <PanelAction>
          <Status status="ok">Synced with Context.dev</Status>
        </PanelAction>
      </PanelHeader>

      <PanelBody>
        <div className="rule-row flex flex-wrap items-center justify-between gap-2 px-4 pt-2">
          <Tabs
            value={activeTab}
            onValueChange={(value) => {
              if (value === 'for_you' || value === 'saved' || value === 'applied') {
                setActiveTab(value);
              }
            }}
          >
            <TabsList aria-label="Feed preview modes">
              <TabsTrigger value="for_you">For You</TabsTrigger>
              <TabsTrigger value="saved">Saved</TabsTrigger>
              <TabsTrigger value="applied">Applied</TabsTrigger>
            </TabsList>
          </Tabs>
          <span className="pb-2 type-label-sm text-text-3">{current.sublabel}</span>
        </div>

        <div key={activeTab} data-motion="reveal">
          {current.rows.map((row) => (
            <div
              key={`${activeTab}-${row.title}`}
              className="rule-row flex items-center justify-between gap-3 px-4 py-3"
            >
              <div className="flex min-w-0 items-baseline gap-4">
                <span className="w-14 shrink-0 type-label text-text-1 data">
                  {row.metric}
                </span>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-baseline gap-x-2">
                    <span className="type-label text-text-1">{row.title}</span>
                    <span className="hidden type-body-sm text-text-3 sm:inline">
                      {row.org}
                    </span>
                  </div>
                  <p className="truncate type-body-sm text-text-2">{row.matchLine}</p>
                </div>
              </div>

              <div className="shrink-0">
                {row.statusTag ? (
                  row.statusTag === 'Submitted' ? (
                    <Status status="ok">{row.statusTag}</Status>
                  ) : (
                    <Badge>{row.statusTag}</Badge>
                  )
                ) : (
                  <Badge
                    kind={CATEGORY_KIND[row.category]}
                    label={CATEGORY_LABELS[row.category]}
                  />
                )}
              </div>
            </div>
          ))}
        </div>
      </PanelBody>

      <PanelFooter className="justify-between">
        <Stat size="default">
          <StatValue>$185k</StatValue>
          <StatLabel>Open value matched today</StatLabel>
        </Stat>
        <Button
          variant="secondary"
          size="sm"
          nativeButton={false}
          role="link"
          render={<a href={ctaHref} />}
        >
          Try with your GitHub
        </Button>
      </PanelFooter>
    </Panel>
  );
}
