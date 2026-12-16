import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  CheckCircle,
  Checkmark,
  Copy,
  Icon,
  Renew,
  SidePanelOpen,
} from '@/components/quartz/icon';
import { Badge } from '@/components/quartz/ui/badge';
import { Button } from '@/components/quartz/ui/button';
import { Input } from '@/components/quartz/ui/input';
import { Stat, StatLabel, StatValue } from '@/components/quartz/ui/stat';
import { Status } from '@/components/quartz/ui/status';
import { Tabs, TabsList, TabsTrigger } from '@/components/quartz/ui/tabs';
import type { OpportunityCategory } from '../../../shared/types';
import { prepareContextOAuth } from '../lib/api';
import { CATEGORY_KIND } from '../lib/categoryKind';
import { CATEGORY_LABELS } from '../lib/format';
import { BrandMark } from './BrandMark';

type ShowcaseTab = 'daily_feed' | 'deep_prep' | 'live_monitors';

interface FeedMatchRow {
  amount: string;
  org: string;
  logo: string;
  title: string;
  reason: string;
  category: OpportunityCategory;
}

interface MonitorRow {
  name: string;
  detail: string;
  checked: string;
}

const DAILY_FEED_ROWS: FeedMatchRow[] = [
  {
    amount: '$100k',
    org: 'Cloudflare',
    logo: '/sources/cloudflare.svg',
    title: 'Cloudflare Startup Credits',
    reason: 'Matches your TypeScript & edge worker repos',
    category: 'startup_credits',
  },
  {
    amount: '$50k',
    org: 'Mozilla Builders',
    logo: '/sources/mozilla-brand.svg',
    title: 'Mozilla Builders Open AI Grant',
    reason: 'Matches your open-source AI agent tooling',
    category: 'grant',
  },
  {
    amount: '$25k',
    org: 'Devpost AI Labs',
    logo: '/sources/devpost.svg',
    title: 'Agentic Web Builders Sprint',
    reason: 'Solo builder track, closes in 6 days',
    category: 'hackathon',
  },
];

const DEEP_PREP_CHECKS = [
  'Open-source MIT/Apache repository verified on GitHub',
  'TypeScript & AI agent stack aligns with cohort theme',
  'No equity required, non-dilutive micro-grant verified',
];

const MONITOR_ROWS: MonitorRow[] = [
  {
    name: 'Open Grants (TypeScript)',
    detail: 'Scanning Mozilla, NLnet, Protocol Labs & foundation portals',
    checked: '18m ago',
  },
  {
    name: 'Global Builder Hackathons',
    detail: 'Tracking solo & AI tracks across Devpost and DoraHacks',
    checked: '18m ago',
  },
  {
    name: 'Cloud & AI Credits',
    detail: 'Verifying Cloudflare, Vercel & GPU compute credit programs',
    checked: '18m ago',
  },
];

const TAB_META: Record<
  ShowcaseTab,
  {
    label: string;
    paneTitle: string;
    paneSub: string;
    agentReply: string;
  }
> = {
  daily_feed: {
    label: 'Daily Feed',
    paneTitle: 'Matched today',
    paneSub: '9 open matches',
    agentReply:
      'Verified 9 open matches from your TypeScript repos. Zero expired links included. Synced via Context.dev.',
  },
  deep_prep: {
    label: 'Deep Prep',
    paneTitle: 'Deep Prep Brief',
    paneSub: 'Mozilla Builders',
    agentReply:
      'Researched past winners and mapped local-agent-kit to Mozilla Builders criteria. Ready to copy into your application.',
  },
  live_monitors: {
    label: 'Live Monitors',
    paneTitle: 'Active monitors',
    paneSub: 'Daily 07:00 UTC',
    agentReply:
      'Running 3 daily Context.dev monitors across 14 portals. Closed and undated listings are dropped automatically.',
  },
};

function extractCandidateUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const token = trimmed.split(/\s+/).find((part) => /^(https?:\/\/)?[a-z0-9.-]+\.[a-z]{2,}(\/\S*)?$/i.test(part));
  if (!token) return null;
  return /^https?:\/\//i.test(token) ? token : `https://${token}`;
}

export function HeroShowcase({
  ctaHref,
  isReadyUser = false,
}: {
  ctaHref: string;
  isReadyUser?: boolean;
}) {
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState<ShowcaseTab>('daily_feed');
  const [promptValue, setPromptValue] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const meta = TAB_META[activeTab];
  const actionLabel = isReadyUser ? 'Open workspace' : 'Connect with Context.dev';

  const handlePromptSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (submitting) return;

    const candidateUrl = extractCandidateUrl(promptValue);
    if (isReadyUser) {
      navigate('/workspace');
      return;
    }

    if (!candidateUrl) {
      window.location.assign(ctaHref);
      return;
    }

    setSubmitting(true);
    try {
      const prepared = await prepareContextOAuth([candidateUrl]);
      window.location.assign(prepared.redirectTo);
    } catch {
      window.location.assign(ctaHref);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div data-testid="hero-showcase" className="sq-showcase-stage">
      <img className="sq-backdrop" src="/meadow.jpeg" alt="" />

      {/* Centered top notched tab dock */}
      <div className="sq-notch-wrap">
        <div className="sq-notch-dock sq-notch-tabs">
          <Tabs
            value={activeTab}
            onValueChange={(value) => {
              if (
                value === 'daily_feed' ||
                value === 'deep_prep' ||
                value === 'live_monitors'
              ) {
                setActiveTab(value);
              }
            }}
          >
            <TabsList aria-label="Sidequest workspace views">
              <TabsTrigger value="daily_feed">Daily Feed</TabsTrigger>
              <TabsTrigger value="deep_prep">Deep Prep</TabsTrigger>
              <TabsTrigger value="live_monitors">Live Monitors</TabsTrigger>
            </TabsList>
          </Tabs>
        </div>
      </div>

      {/* Floating 2-pane Sidequest desktop window */}
      <div data-surface="overlay" className="sq-showcase-window text-start">
        {/* Window title bar */}
        <div className="rule-row flex items-center justify-between gap-3 bg-page px-4 py-2.5">
          <svg
            aria-hidden="true"
            focusable="false"
            viewBox="0 0 42 10"
            className="sq-win-dots"
          >
            <circle cx="5" cy="5" r="4" className="sq-win-dot-1" />
            <circle cx="21" cy="5" r="4" className="sq-win-dot-2" />
            <circle cx="37" cy="5" r="4" className="sq-win-dot-3" />
          </svg>

          <div className="flex items-center gap-2 type-label-sm text-text-2">
            <span className="text-text-1">Sidequest</span>
            <span className="text-text-3">Context.dev</span>
          </div>

          <Status status="ok">Synced</Status>
        </div>

        {/* 2-pane desktop split */}
        <div className="sq-window-grid">
          {/* Left Pane (~36%): Context.dev live agent workflow */}
          <div className="sq-window-left bg-page p-4">
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span
                    className="inline-flex size-5 shrink-0 items-center justify-center rounded-inner bg-ink text-text-inverse"
                    aria-hidden="true"
                  >
                    <BrandMark variant="mark" size="sm" className="h-2.5 w-auto text-text-inverse" />
                  </span>
                  <span className="type-label-sm text-text-1">{meta.label}</span>
                </div>
                <Icon icon={SidePanelOpen} size={12} className="text-text-3" />
              </div>

              {/* Scanned profile prompt */}
              <div className="well ml-5 rounded-soft px-3 py-2.5">
                <p className="type-body-sm text-text-1">
                  Scan <code className="type-code-sm text-text-1">github.com/octocat</code> for
                  open grants, startup credits &amp; hackathons
                </p>
              </div>

              {/* Context.dev agent status reply */}
              <div key={`reply-${activeTab}`} data-motion="reveal" className="space-y-3">
                <p className="type-body-sm text-text-2">{meta.agentReply}</p>

                <div className="flex flex-wrap items-center gap-3 type-label-sm text-text-3 data">
                  <span className="inline-flex items-center gap-1.5">
                    <Icon icon={CheckCircle} size={12} className="text-text-2" />
                    <span>9 open matches</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <Icon icon={Renew} size={12} className="text-text-2" />
                    <span>0 expired</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <Icon icon={Copy} size={12} className="text-text-2" />
                    <span>Context.dev</span>
                  </span>
                </div>
              </div>
            </div>

            {/* Interactive bottom prompt bar wired to OAuth / URL prepare */}
            <form
              onSubmit={handlePromptSubmit}
              className="sq-prompt-bar mt-5 flex items-center justify-between gap-2 px-3 py-2"
            >
              <Input
                type="text"
                size="sm"
                value={promptValue}
                onChange={(e) => setPromptValue(e.target.value)}
                placeholder="GitHub or portfolio link"
                aria-label="GitHub or portfolio link"
                data-testid="hero-url-input"
                className="sq-prompt-input"
              />
              <Button
                type="submit"
                variant="secondary"
                size="icon-xs"
                disabled={submitting}
                aria-label={actionLabel}
              >
                <Icon icon={ArrowRight} size={12} />
              </Button>
            </form>
          </div>

          {/* Right Pane (~64%): Interactive real Sidequest content */}
          <div className="sq-window-right bg-page">
            <div>
              <div className="rule-row flex items-center justify-between gap-2 px-4 py-3">
                <span className="type-label text-text-1">{meta.paneTitle}</span>
                <span className="type-label-sm text-text-3 data">{meta.paneSub}</span>
              </div>

              <div key={activeTab} data-motion="reveal">
                {activeTab === 'daily_feed' && (
                  <div>
                    {DAILY_FEED_ROWS.map((row) => (
                      <div
                        key={row.title}
                        className="sq-feed-row rule-row px-4 py-3.5"
                      >
                        <div className="sq-feed-details">
                          <span className="type-label text-text-1 data">
                            {row.amount}
                          </span>
                          <img className="sq-feed-mark" src={row.logo} alt="" />
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-baseline gap-x-2">
                              <span className="type-label text-text-1">{row.title}</span>
                              <span className="hidden type-body-sm text-text-3 sm:inline">
                                {row.org}
                              </span>
                            </div>
                            <p className="truncate type-body-sm text-text-2">{row.reason}</p>
                          </div>
                        </div>

                        <div className="shrink-0">
                          <Badge
                            kind={CATEGORY_KIND[row.category]}
                            label={CATEGORY_LABELS[row.category]}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {activeTab === 'deep_prep' && (
                  <div>
                    <div className="rule-row flex flex-wrap items-center justify-between gap-2 px-4 py-3.5">
                      <div>
                        <p className="type-label text-text-1">Mozilla Builders Open AI Grant</p>
                        <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 type-body-sm text-text-2 data">
                          <span>$50,000 non-dilutive</span>
                          <span className="text-text-3">Closes in 11 days</span>
                        </div>
                      </div>
                      <Badge kind="run" label="Grant" />
                    </div>

                    <div className="rule-row space-y-2 px-4 py-3">
                      {DEEP_PREP_CHECKS.map((line) => (
                        <div
                          key={line}
                          className="flex items-center gap-2 type-body-sm text-text-2"
                        >
                          <Icon icon={Checkmark} size={12} className="text-text-1" />
                          <span>{line}</span>
                        </div>
                      ))}
                    </div>

                    <div className="px-4 py-3.5">
                      <p className="type-label-sm text-text-3">Tailored pitch starter</p>
                      <div className="well mt-1.5 rounded-soft px-3 py-2.5">
                        <p className="type-body-sm text-text-1">
                          Lead with your local-first TypeScript eval harness benchmarks and zero-key
                          onboarding flow for independent open-source teams.
                        </p>
                      </div>
                    </div>
                  </div>
                )}

                {activeTab === 'live_monitors' && (
                  <div>
                    {MONITOR_ROWS.map((monitor) => (
                      <div
                        key={monitor.name}
                        className="rule-row flex items-center justify-between gap-3 px-4 py-3.5"
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-baseline gap-x-2">
                            <span className="type-label text-text-1">{monitor.name}</span>
                            <span className="type-label-sm text-text-3 data">
                              Scanned {monitor.checked}
                            </span>
                          </div>
                          <p className="mt-0.5 truncate type-body-sm text-text-2">
                            {monitor.detail}
                          </p>
                        </div>
                        <div className="shrink-0">
                          <Status status="ok">Active</Status>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Right pane footer */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-hair px-4 py-3">
              {activeTab === 'daily_feed' ? (
                <Stat size="default">
                  <StatValue>$185k</StatValue>
                  <StatLabel>Open value matched today</StatLabel>
                </Stat>
              ) : activeTab === 'deep_prep' ? (
                <Status status="ok">Saved permanently</Status>
              ) : (
                <Status status="ok">Expired links removed automatically</Status>
              )}

              <Button
                variant="secondary"
                size="sm"
                nativeButton={false}
                role="link"
                render={<a href={ctaHref} />}
              >
                {actionLabel}
              </Button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
