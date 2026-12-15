import { ArrowRight, Check, Sparkles } from 'lucide-react';
import { useState } from 'react';
import type { OpportunityCategory } from '../../../shared/types';
import { CategoryPill } from './CategoryPill';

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
        matchLine: 'Solo builder track · Closes in 6 days',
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
        matchLine: 'Bookmarked · $25,000 cash + API credits',
        category: 'hackathon',
      },
      {
        metric: '11d left',
        org: 'Mozilla Builders',
        title: 'Open AI Tooling Micro-Grant',
        matchLine: 'Bookmarked · Non-dilutive $50,000 grant',
        category: 'grant',
      },
      {
        metric: 'Rolling',
        org: 'Emergent Ventures',
        title: 'Independent Builder Fellowship',
        matchLine: 'Verified open · Fast 2-week review',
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
        matchLine: 'Submitted · Prep brief exported',
        category: 'grant',
        statusTag: 'Submitted',
      },
      {
        metric: '$100k',
        org: 'Cloudflare',
        title: 'Startup Cloud & Workers Credits',
        matchLine: 'Drafting · 4 checklist items ready',
        category: 'startup_credits',
        statusTag: 'Drafting',
      },
      {
        metric: '$8k',
        org: 'Algora',
        title: 'Open-Source Runtime Bounty',
        matchLine: 'Interview · Demo walkthrough scheduled',
        category: 'bounty',
        statusTag: 'Interview',
      },
    ],
  },
};

const CROSSHAIR_POSITIONS = [
  { top: '14%', left: '8%' },
  { top: '34%', left: '16%' },
  { top: '68%', left: '11%' },
  { top: '18%', right: '14%' },
  { top: '44%', right: '9%' },
  { top: '76%', right: '17%' },
  { top: '86%', left: '42%' },
];

export function HeroShowcase({ ctaHref }: { ctaHref: string }) {
  const [activeTab, setActiveTab] = useState<PreviewTab>('for_you');
  const current = PREVIEW_DATA[activeTab];

  return (
    <div
      data-testid="hero-showcase"
      className="relative mx-auto mt-12 max-w-[1040px] overflow-hidden rounded-[20px] border border-[#EAECEF] bg-[#F7F8FA] px-4 py-10 sm:px-8 sm:py-14"
    >
      {/* Subtle 48px architectural grid */}
      <div className="arch-grid pointer-events-none absolute inset-0" aria-hidden="true" />

      {/* Organic cobalt radial mesh glow: top-right corner ONLY */}
      <div
        className="pointer-events-none absolute -top-24 -right-20 h-[320px] w-[360px] rounded-full bg-[#1D85FF]/45 blur-[70px]"
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute -top-10 right-10 h-[210px] w-[240px] rounded-full bg-[#60A5FA]/40 blur-[54px]"
        aria-hidden="true"
      />

      {/* Organic cobalt radial mesh glow: bottom-left corner ONLY */}
      <div
        className="pointer-events-none absolute -bottom-28 -left-20 h-[330px] w-[380px] rounded-full bg-[#1D85FF]/50 blur-[72px]"
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute -bottom-14 left-24 h-[210px] w-[240px] rounded-full bg-[#60A5FA]/40 blur-[56px]"
        aria-hidden="true"
      />

      {/* Subtle cobalt '+' crosshairs aligned across the outer grid */}
      {CROSSHAIR_POSITIONS.map((pos, index) => (
        <span
          key={index}
          style={pos}
          aria-hidden="true"
          className="pointer-events-none absolute hidden select-none text-[13px] font-light leading-none text-[#1D85FF]/50 sm:block"
        >
          +
        </span>
      ))}

      {/* Centered floating stack */}
      <div className="relative z-10 mx-auto flex max-w-[540px] flex-col gap-3">
        {/* Top floating white pill */}
        <div
          className="mx-auto flex w-full items-center gap-3 rounded-2xl border border-[#EAECEF]/90 bg-white px-4 py-3"
          style={{ boxShadow: 'var(--shadow-float)' }}
        >
          <div className="flex -space-x-2 shrink-0" aria-hidden="true">
            <span className="inline-flex h-7 w-7 items-center justify-center rounded-full border-2 border-white bg-[#EFF6FF] text-[10px] font-semibold text-[#1D6FE2]">
              PL
            </span>
            <span className="inline-flex h-7 w-7 items-center justify-center rounded-full border-2 border-white bg-[#FEF9E7] text-[10px] font-semibold text-[#B7791F]">
              YC
            </span>
            <span className="inline-flex h-7 w-7 items-center justify-center rounded-full border-2 border-white bg-[#ECFDF3] text-[10px] font-semibold text-[#15803D]">
              MB
            </span>
          </div>
          <p className="text-[13.5px] text-[#374151]">
            Sidequest verified{' '}
            <span className="font-semibold text-[#1D85FF] tabular-nums">9 open matches</span> today
          </p>
        </div>

        {/* Center elevated white card + desktop floating callout chips in outer grid margins */}
        <div className="relative">
          {/* Right desktop floating chip */}
          <div
            className="pointer-events-none absolute left-[calc(100%+12px)] top-[34%] z-20 hidden w-[184px] items-start gap-2.5 rounded-xl border border-[#EAECEF] bg-white px-3 py-2.5 lg:flex xl:w-[208px]"
            style={{ boxShadow: 'var(--shadow-float)' }}
          >
            <span className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#EFF6FF] text-[#1D85FF]">
              <Sparkles className="h-3 w-3" />
            </span>
            <span className="min-w-0 leading-[1.35]">
              <span className="block text-[12px] font-medium text-[#111315]">
                Deep Prep Brief ready
              </span>
              <span className="block text-[11px] text-[#6B7280]">Tailored to your repos</span>
            </span>
          </div>

          {/* Left desktop floating chip */}
          <div
            className="pointer-events-none absolute right-[calc(100%+12px)] bottom-[16%] z-20 hidden w-[176px] items-start gap-2.5 rounded-xl border border-[#EAECEF] bg-white px-3 py-2.5 lg:flex xl:w-[196px]"
            style={{ boxShadow: 'var(--shadow-float)' }}
          >
            <span className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#ECFDF3] text-[#15803D]">
              <Check className="h-3 w-3" />
            </span>
            <span className="min-w-0 leading-[1.35]">
              <span className="block text-[12px] font-medium text-[#111315]">Verified open</span>
              <span className="block text-[11px] text-[#6B7280] tabular-nums">
                Closes in 9 days
              </span>
            </span>
          </div>

          <div
            className="rounded-[18px] border border-[#EAECEF] bg-white p-4 sm:p-5"
            style={{ boxShadow: 'var(--shadow-elevated)' }}
          >
            {/* Interactive segmented tabs */}
            <div
              role="tablist"
              aria-label="Feed preview modes"
              className="grid grid-cols-3 rounded-full bg-[#F5F6F8] p-1"
            >
              {(
                [
                  { id: 'for_you', label: 'For You' },
                  { id: 'saved', label: 'Saved' },
                  { id: 'applied', label: 'Applied' },
                ] as const
              ).map((tab) => {
                const isActive = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    onClick={() => setActiveTab(tab.id)}
                    className={`rounded-full px-3 py-1.5 text-[12.5px] font-medium transition-all cursor-pointer sq-focus ${
                      isActive
                        ? 'bg-white text-[#111315] shadow-[0_1px_3px_rgba(15,23,42,0.08)]'
                        : 'text-[#6B7280] hover:text-[#111315]'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            {/* Card status row */}
            <div className="mt-4 flex items-center justify-between border-b border-[#F1F3F5] pb-3 text-[12px]">
              <span className="font-medium text-[#111315]">{current.sublabel}</span>
              <span className="inline-flex items-center gap-1.5 text-[#6B7280]">
                <span className="h-2 w-2 rounded-full bg-[#15803D]" aria-hidden="true" />
                <span>Synced with Context.dev</span>
              </span>
            </div>

            {/* 3 crisp preview rows */}
            <div className="mt-1 divide-y divide-[#F3F4F6]">
              {current.rows.map((row) => (
                <div
                  key={`${activeTab}-${row.title}`}
                  className="flex items-center justify-between gap-2.5 py-3 sm:gap-3"
                >
                  <div className="flex min-w-0 items-baseline gap-2.5 sm:gap-3.5">
                    <span className="w-[46px] shrink-0 text-[13px] font-semibold text-[#111315] tabular-nums sm:w-[54px] sm:text-[13.5px]">
                      {row.metric}
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-[13px] font-medium text-[#111315] sm:text-[13.5px]">
                        <span className="hidden font-normal text-[#6B7280] sm:inline">
                          {row.org} ·{' '}
                        </span>
                        {row.title}
                      </p>
                      <p className="truncate text-[11.5px] text-[#6B7280] sm:text-[12px]">
                        {row.matchLine}
                      </p>
                    </div>
                  </div>
                  <div className="shrink-0">
                    {row.statusTag ? (
                      <span className="inline-flex items-center rounded-full bg-[#ECFDF3] px-2.5 py-0.5 text-[11.5px] font-medium text-[#15803D]">
                        {row.statusTag}
                      </span>
                    ) : (
                      <CategoryPill category={row.category} />
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Bottom summary white bar */}
        <div
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#EAECEF]/90 bg-white px-5 py-4"
          style={{ boxShadow: 'var(--shadow-float)' }}
        >
          <div>
            <p className="text-[24px] font-semibold leading-none tracking-[-0.025em] text-[#111315] tabular-nums">
              $185k
            </p>
            <p className="mt-1 text-[12px] text-[#6B7280]">Open value matched today</p>
          </div>
          <a
            href={ctaHref}
            className="inline-flex items-center gap-1.5 rounded-[10px] border border-[#EAECEF] bg-white px-3.5 py-2 text-[13px] font-medium text-[#111315] transition-colors hover:border-[#D5D9E0] hover:bg-[#F7F8FA] sq-focus"
          >
            <span>Try with your GitHub</span>
            <ArrowRight className="h-3.5 w-3.5 text-[#6B7280]" />
          </a>
        </div>
      </div>
    </div>
  );
}
