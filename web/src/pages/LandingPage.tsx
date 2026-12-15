import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Checkmark, Icon } from '@/components/quartz/icon';
import {
  Alert,
  AlertClose,
  AlertDescription,
} from '@/components/quartz/ui/alert';
import { Avatar } from '@/components/quartz/ui/avatar';
import { Badge } from '@/components/quartz/ui/badge';
import { Button } from '@/components/quartz/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/quartz/ui/card';
import {
  DataList,
  DataListItem,
  DataListLabel,
  DataListValue,
} from '@/components/quartz/ui/data-list';
import {
  Panel,
  PanelAction,
  PanelBody,
  PanelFooter,
  PanelHeader,
  PanelTitle,
} from '@/components/quartz/ui/panel';
import {
  SegmentedControl,
  SegmentedControlItem,
} from '@/components/quartz/ui/segmented-control';
import { Status } from '@/components/quartz/ui/status';
import { BrandMark } from '../components/BrandMark';
import { HeroShowcase } from '../components/HeroShowcase';
import { useSession } from '../context/SessionContext';

const SOURCES = [
  'Devpost',
  'DoraHacks',
  'YC Grants',
  'Cloud Credits',
  'Protocol Labs',
  'GitHub Sponsors',
  'Luma',
  'Foundation Portals',
];

const PIPELINE_STEPS = [
  { label: 'GitHub URL', detail: 'Public repos only' },
  { label: 'Stack parsed', detail: 'TypeScript, AI, Infra' },
  { label: 'Daily monitors', detail: 'Live web scan' },
  { label: 'Deadline checked', detail: 'Expired removed' },
  { label: 'Feed updated', detail: 'Ranked for you' },
];

export function LandingPage() {
  const { authenticated, account } = useSession();
  const [searchParams, setSearchParams] = useSearchParams();
  const [featureTab, setFeatureTab] = useState<'daily_feed' | 'deep_prep'>('daily_feed');

  const declined = searchParams.get('declined') === '1';
  const authError = searchParams.get('auth_error');
  const isReadyUser = authenticated && Boolean(account?.onboarded);
  const primaryHref = isReadyUser ? '/feed' : '/auth/context/start';

  const dismissNotice = () => {
    const next = new URLSearchParams(searchParams);
    next.delete('declined');
    next.delete('auth_error');
    setSearchParams(next, { replace: true });
  };

  return (
    <div className="min-h-dvh text-text-1">
      {/* 1. Light editorial top announcement hairline strip */}
      <div className="border-b border-hair bg-page px-(--gutter-sm) py-2 text-center type-body-sm text-text-2">
        <p className="inline-flex flex-wrap items-center justify-center gap-x-2 gap-y-1">
          <span>Free forever using your own Context.dev credits.</span>
          <a
            href="#how-it-works"
            className="type-label text-text-1 underline underline-offset-4 transition-colors duration-(--dur-fast) hover:text-text-2"
          >
            See how it works
          </a>
        </p>
      </div>

      {/* 2. Solid minimal sticky navbar */}
      <header className="sticky top-0 z-10 border-b border-hair bg-page">
        <div className="mx-auto flex h-(--topbar) max-w-(--container) items-center justify-between px-(--gutter-sm) sm:px-(--gutter)">
          <Link to="/" className="rounded-soft">
            <BrandMark />
          </Link>

          <nav aria-label="Landing sections" className="hidden items-center gap-6 md:flex">
            <a
              href="#how-it-works"
              className="type-label text-text-2 transition-colors duration-(--dur-fast) hover:text-text-1"
            >
              How it works
            </a>
            <a
              href="#sources"
              className="type-label text-text-2 transition-colors duration-(--dur-fast) hover:text-text-1"
            >
              Sources
            </a>
            <a
              href="#credits"
              className="type-label text-text-2 transition-colors duration-(--dur-fast) hover:text-text-1"
            >
              Credits
            </a>
          </nav>

          <div>
            {isReadyUser ? (
              <Button
                variant="secondary"
                size="sm"
                nativeButton={false}
                  role="link"
                render={<Link to="/feed" />}
              >
                Open your feed
              </Button>
            ) : (
              <Button
                variant="secondary"
                size="sm"
                nativeButton={false}
                  role="link"
                render={<a href="/auth/context/start" />}
              >
                Sign in
              </Button>
            )}
          </div>
        </div>
      </header>

      {/* Dismissible inline auth notice */}
      {(declined || authError) && (
        <div className="mx-auto max-w-2xl px-(--gutter-sm) pt-6 sm:px-(--gutter)">
          <Alert data-testid="auth-notice" onDismiss={dismissNotice}>
            <AlertDescription>
              {declined
                ? "Sign-in was canceled. You can connect with Context.dev whenever you're ready."
                : 'We could not finish signing you in with Context.dev. Please try connecting again.'}
            </AlertDescription>
            <AlertClose label="Dismiss notice" />
          </Alert>
        </div>
      )}

      {/* Subtle editorial column framed by delicate container-edge hairlines */}
      <main>
        <div className="mx-auto max-w-(--container) bg-page lg:border-x lg:border-hair">
          {/* 3. Hero Section */}
          <section className="border-b border-hair px-(--gutter-sm) pt-14 pb-16 sm:px-(--gutter) sm:pt-20 sm:pb-20 lg:px-10">
            <div className="mx-auto flex max-w-5xl flex-col items-center text-center">
              <h1 className="type-display text-text-1 sm:type-display-lg">
                Grants, credits, and hackathons,
                <br />
                <span className="text-text-3">matched to what you build</span>
              </h1>

              <p className="mt-5 max-w-(--measure) type-body-lg text-text-2">
                Paste your GitHub or portfolio. Sidequest scans the live web every morning, verifies
                deadlines, and preps your applications in one click.
              </p>

              <div className="mt-8">
                <Button
                  variant="primary"
                  size="lg"
                  arrow
                  nativeButton={false}
                  role="link"
                  data-testid="hero-primary-cta"
                  render={<a href={primaryHref} />}
                >
                  {isReadyUser ? 'Open your feed' : 'Connect with Context.dev'}
                </Button>
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 type-body-sm text-text-3 data">
                <span>Free forever</span>
                <span>Runs on your 1,000 free monthly Context.dev credits</span>
                <span>No API keys</span>
              </div>
            </div>

            <HeroShowcase ctaHref={primaryHref} />
          </section>

          {/* 4. Low-Key Source Strip */}
          <section
            id="sources"
            className="border-b border-hair px-(--gutter-sm) py-10 sm:px-(--gutter) lg:px-10"
          >
            <p className="text-center type-body-sm text-text-3">
              Continuously monitoring live builder programs across
            </p>
            <div className="mt-5 flex flex-wrap items-center justify-center gap-x-8 gap-y-3 type-label text-text-2">
              {SOURCES.map((source) => (
                <span key={source} className="whitespace-nowrap select-none">
                  {source}
                </span>
              ))}
            </div>
          </section>

          {/* 5. Compact Feature Showcase */}
          <section
            id="how-it-works"
            className="px-(--gutter-sm) py-16 sm:px-(--gutter) sm:py-20 lg:px-10"
          >
            <div className="mx-auto flex max-w-2xl flex-col items-center text-center">
              <h2 className="type-heading-lg text-text-1 sm:type-display">
                Everything you need to apply,{' '}
                <span className="text-text-3">without the tab chaos</span>
              </h2>
              <p className="mt-4 type-body-lg text-text-2">
                A verified daily feed on autopilot, plus deep research only when you decide to
                apply.
              </p>

              <div className="mt-7">
                <SegmentedControl
                  value={featureTab}
                  onValueChange={(value) => {
                    if (value === 'daily_feed' || value === 'deep_prep') {
                      setFeatureTab(value);
                    }
                  }}
                  aria-label="Feature mode"
                >
                  <SegmentedControlItem value="daily_feed">Daily Feed</SegmentedControlItem>
                  <SegmentedControlItem value="deep_prep">Deep Prep</SegmentedControlItem>
                </SegmentedControl>
              </div>
            </div>

            <div key={featureTab} data-motion="reveal" className="mt-10">
              {featureTab === 'daily_feed' ? (
                <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
                  <Card size="lg">
                    <CardHeader>
                      <CardTitle>
                        <h3 className="type-heading-xs text-text-1">Verified daily matches</h3>
                      </CardTitle>
                      <CardDescription>
                        Sidequest reads your public stack, checks official portals every morning,
                        and filters out every closed or undated listing before it reaches your feed.
                      </CardDescription>
                    </CardHeader>
                    <CardContent className="gap-0 p-0">
                      {PIPELINE_STEPS.map((step) => (
                        <div
                          key={step.label}
                          className="rule-row flex items-center justify-between gap-4 px-4 py-3"
                        >
                          <span className="type-label text-text-1">{step.label}</span>
                          <span className="type-body-sm text-text-2">{step.detail}</span>
                        </div>
                      ))}
                    </CardContent>
                  </Card>

                  <Panel data-kind="run">
                    <PanelHeader>
                      <div className="flex min-w-0 items-center gap-2.5">
                        <Avatar type="source" name="Mozilla Builders" size="sm" decorative />
                        <PanelTitle>Open AI Tooling Grant</PanelTitle>
                      </div>
                      <PanelAction>
                        <Badge kind="run" label="Grant" />
                      </PanelAction>
                    </PanelHeader>

                    <PanelBody>
                      <div className="rule-row px-4 py-3">
                        <DataList orientation="horizontal" size="sm">
                          <DataListItem>
                            <DataListLabel>Funding</DataListLabel>
                            <DataListValue numeric>$50,000 non-dilutive</DataListValue>
                          </DataListItem>
                          <DataListItem>
                            <DataListLabel>Deadline</DataListLabel>
                            <DataListValue numeric>Closes in 11 days</DataListValue>
                          </DataListItem>
                        </DataList>
                      </div>

                      <div>
                        {[
                          'Global eligibility verified on official portal',
                          'TypeScript / AI stack matches your public repos',
                          'No equity required, non-dilutive micro-grant',
                        ].map((line) => (
                          <div
                            key={line}
                            className="rule-row flex items-center gap-2.5 px-4 py-2.5 type-body-sm text-text-2"
                          >
                            <Icon icon={Checkmark} size={12} className="text-text-1" />
                            <span>{line}</span>
                          </div>
                        ))}
                      </div>
                    </PanelBody>

                    <PanelFooter>
                      <Status status="ok">Expired links removed automatically</Status>
                    </PanelFooter>
                  </Panel>
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
                  <Card size="lg">
                    <CardHeader>
                      <CardTitle>
                        <h3 className="type-heading-xs text-text-1">1-click Deep Prep Brief</h3>
                      </CardTitle>
                      <CardDescription>
                        Researches past winners, judging criteria, and maps your exact repos to the
                        sponsor&apos;s rubric.
                      </CardDescription>
                    </CardHeader>
                    <CardContent className="gap-0 p-0">
                      {[
                        {
                          title: 'Past winners & selection signals',
                          desc: 'Extracts what reviewers actually reward for this specific cohort.',
                        },
                        {
                          title: 'Repo-to-rubric mapping',
                          desc: 'Highlights which public project and milestone to lead with.',
                        },
                        {
                          title: 'Saved permanently to the opportunity',
                          desc: 'Generate once (~100 credits), reopen anytime at zero cost.',
                        },
                      ].map((item) => (
                        <div key={item.title} className="rule-row px-4 py-3.5">
                          <p className="type-label text-text-1">{item.title}</p>
                          <p className="mt-1 type-body-sm text-text-2">{item.desc}</p>
                        </div>
                      ))}
                    </CardContent>
                  </Card>

                  <Panel data-kind="run">
                    <PanelHeader>
                      <PanelTitle>Deep Prep Brief</PanelTitle>
                      <PanelAction>
                        <Badge kind="run" label="Tailored to your profile" />
                      </PanelAction>
                    </PanelHeader>

                    <PanelBody>
                      <div className="rule-row px-4 py-3.5">
                        <p className="type-label-sm text-text-3">Recommended angle</p>
                        <p className="mt-1.5 type-body-sm text-text-1">
                          Lead with measurable local-first latency benchmarks and zero-config setup
                          for independent developers.
                        </p>
                      </div>

                      <div className="px-4 py-3.5">
                        <p className="type-label-sm text-text-3">Repo to lead with</p>
                        <div className="well mt-1.5 rounded-soft px-3 py-2">
                          <code className="type-code-sm text-text-1">
                            github.com/maya-chen/local-agent-kit
                          </code>
                        </div>
                        <p className="mt-1.5 type-body-sm text-text-2">
                          Direct proof of shipped TypeScript developer tooling with active users.
                        </p>
                      </div>
                    </PanelBody>

                    <PanelFooter>
                      <Status status="ok">Copied to application</Status>
                    </PanelFooter>
                  </Panel>
                </div>
              )}
            </div>
          </section>
        </div>
      </main>

      {/* 6. Minimal Footer */}
      <footer id="credits" className="border-t border-hair bg-page">
        <div className="mx-auto flex max-w-(--container) flex-col items-start justify-between gap-4 px-(--gutter-sm) py-10 sm:flex-row sm:items-center sm:px-(--gutter)">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-3">
              <BrandMark size="sm" />
              <span className="type-body-sm text-text-2">Powered by Context.dev OAuth</span>
            </div>
            <p className="type-body-sm text-text-3">
              Reads public profile links only. Disconnect anytime.
            </p>
          </div>
          <Button
            variant="ghost"
            size="sm"
            nativeButton={false}
                  role="link"
            render={<a href={primaryHref} />}
          >
            {isReadyUser ? 'Open your feed' : 'Connect with Context.dev'}
          </Button>
        </div>
      </footer>
    </div>
  );
}
