import { ArrowRight, Check, FileText, GitBranch, ShieldCheck, Sparkles, X } from 'lucide-react';
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { BrandMark } from '../components/BrandMark';
import { CategoryPill } from '../components/CategoryPill';
import { HeroShowcase } from '../components/HeroShowcase';
import { SplitButton } from '../components/SplitButton';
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
  { label: 'Stack Parsed', detail: 'TypeScript, AI, Infra' },
  { label: 'Daily Monitors', detail: 'Live web scan' },
  { label: 'Deadline Checked', detail: 'Expired removed' },
  { label: 'Feed Updated', detail: 'Ranked for you' },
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
    <div className="min-h-screen bg-white text-[#111315]">
      {/* 1. Top announcement strip */}
      <div className="flex min-h-9 w-full items-center justify-center bg-[#111315] px-4 py-1.5 text-center text-[12px] leading-[1.4] text-white/90">
        <p>
          <span>Free forever using your own Context.dev credits. </span>
          <a
            href="#how-it-works"
            className="inline-flex items-center gap-1 whitespace-nowrap font-medium text-white underline decoration-white/40 underline-offset-4 transition-colors hover:decoration-white"
          >
            <span>See how it works</span>
            <ArrowRight className="h-3 w-3" />
          </a>
        </p>
      </div>

      {/* 2. Minimal sticky navbar */}
      <header className="sticky top-0 z-30 h-16 border-b border-[#EAECEF] bg-white/95 backdrop-blur-sm">
        <div className="mx-auto flex h-full max-w-[1080px] items-center justify-between px-4 sm:px-6">
          <Link to="/" className="sq-focus rounded-md">
            <BrandMark />
          </Link>

          <nav aria-label="Landing sections" className="hidden items-center gap-7 md:flex">
            <a
              href="#how-it-works"
              className="text-[13.5px] font-medium text-[#6B7280] transition-colors hover:text-[#111315]"
            >
              How it works
            </a>
            <a
              href="#sources"
              className="text-[13.5px] font-medium text-[#6B7280] transition-colors hover:text-[#111315]"
            >
              Sources
            </a>
            <a
              href="#credits"
              className="text-[13.5px] font-medium text-[#6B7280] transition-colors hover:text-[#111315]"
            >
              Credits
            </a>
          </nav>

          <div>
            {isReadyUser ? (
              <Link
                to="/feed"
                className="inline-flex items-center gap-1.5 rounded-[10px] border border-[#EAECEF] bg-white px-4 py-2 text-[13.5px] font-medium text-[#111315] transition-colors hover:border-[#D5D9E0] hover:bg-[#F7F8FA] sq-focus"
              >
                <span>Open your feed</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            ) : (
              <a
                href="/auth/context/start"
                className="inline-flex items-center rounded-[10px] border border-[#EAECEF] bg-white px-4 py-2 text-[13.5px] font-medium text-[#111315] transition-colors hover:border-[#D5D9E0] hover:bg-[#F7F8FA] sq-focus"
              >
                Sign in
              </a>
            )}
          </div>
        </div>
      </header>

      {/* Dismissible inline auth notice */}
      {(declined || authError) && (
        <div
          role="status"
          data-testid="auth-notice"
          className="mx-auto mt-6 max-w-[640px] px-4 sm:px-6"
        >
          <div className="flex items-start justify-between gap-3 rounded-xl border border-[#EAECEF] bg-[#F7F8FA] px-4 py-3 text-[13px] text-[#374151]">
            <p>
              {declined
                ? "Sign-in was canceled. You can connect with Context.dev whenever you're ready."
                : 'We could not finish signing you in with Context.dev. Please try connecting again.'}
            </p>
            <button
              type="button"
              onClick={dismissNotice}
              aria-label="Dismiss notice"
              className="rounded-md p-0.5 text-[#6B7280] transition-colors hover:text-[#111315] cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      <main>
        {/* 3. Hero Section */}
        <section className="mx-auto max-w-[1120px] px-4 pt-14 pb-16 sm:px-6 sm:pt-20">
          <div className="mx-auto flex max-w-[760px] flex-col items-center text-center">
            {/* Eyebrow pill */}
            <div className="inline-flex items-center gap-2 rounded-full border border-[#EAECEF] bg-white px-3.5 py-1 text-[12px] font-medium text-[#6B7280]">
              <span className="h-1.5 w-1.5 rounded-full bg-[#1D85FF]" aria-hidden="true" />
              <span>Opportunity radar for software builders</span>
            </div>

            {/* Two-tone display headline */}
            <h1 className="mt-6 text-4xl font-medium leading-[1.08] tracking-[-0.035em] text-[#111315] sm:text-5xl lg:text-[56px]">
              Grants, credits, and hackathons,
              <br />
              <span className="text-[#9499A3]">matched to what you build</span>
            </h1>

            {/* Concise 2-line subheadline */}
            <p className="mt-5 max-w-[540px] text-[15.5px] leading-[1.6] text-[#6B7280] sm:text-[16px]">
              Paste your GitHub or portfolio. Sidequest scans the live web every morning, verifies
              deadlines, and preps your applications in one click.
            </p>

            {/* Signature Split Primary CTA */}
            <div className="mt-8">
              <SplitButton href={primaryHref} testId="hero-primary-cta">
                {isReadyUser ? 'Open your feed' : 'Connect with Context.dev'}
              </SplitButton>
            </div>

            {/* Micro trust note */}
            <p className="mt-3.5 text-[12px] text-[#6B7280] tabular-nums">
              Free forever · Runs on your 1,000 free monthly Context.dev credits · No API keys
            </p>
          </div>

          {/* Architectural Grid Hero Showcase Frame */}
          <HeroShowcase ctaHref={primaryHref} />
        </section>

        {/* 4. Low-Key Source Strip */}
        <section id="sources" className="mx-auto max-w-[1080px] px-4 py-12 sm:px-6">
          <p className="text-center text-[13px] font-medium text-[#6B7280]">
            Continuously monitoring live builder programs across
          </p>
          <div className="mask-fade-x mt-6 overflow-hidden py-2">
            <div className="flex flex-wrap items-center justify-center gap-x-6 gap-y-3 text-[14px] font-medium tracking-[-0.015em] text-[#9499A3] sm:gap-x-8">
              {SOURCES.map((source) => (
                <span key={source} className="whitespace-nowrap select-none">
                  {source}
                </span>
              ))}
            </div>
          </div>
        </section>

        {/* 5. Compact Feature Showcase */}
        <section id="how-it-works" className="mx-auto max-w-[1080px] px-4 pt-12 pb-20 sm:px-6">
          <div className="mx-auto max-w-[640px] text-center">
            <h2 className="text-3xl font-medium leading-[1.12] tracking-[-0.035em] text-[#111315] sm:text-[42px]">
              Everything you need to apply,{' '}
              <span className="text-[#9499A3]">without the tab chaos</span>
            </h2>
            <p className="mt-4 text-[15px] leading-[1.6] text-[#6B7280]">
              A verified daily feed on autopilot, plus deep research only when you decide to apply.
            </p>

            {/* Segmented pill toggle */}
            <div className="mt-7 inline-flex rounded-full border border-[#EAECEF] bg-[#F5F6F8] p-1">
              <button
                type="button"
                onClick={() => setFeatureTab('daily_feed')}
                className={`rounded-full px-4 py-1.5 text-[13px] font-medium transition-all cursor-pointer sq-focus ${
                  featureTab === 'daily_feed'
                    ? 'bg-white text-[#111315] shadow-[0_1px_2px_rgba(15,23,42,0.08)]'
                    : 'text-[#6B7280] hover:text-[#111315]'
                }`}
              >
                Daily Feed
              </button>
              <button
                type="button"
                onClick={() => setFeatureTab('deep_prep')}
                className={`rounded-full px-4 py-1.5 text-[13px] font-medium transition-all cursor-pointer sq-focus ${
                  featureTab === 'deep_prep'
                    ? 'bg-white text-[#111315] shadow-[0_1px_2px_rgba(15,23,42,0.08)]'
                    : 'text-[#6B7280] hover:text-[#111315]'
                }`}
              >
                Deep Prep
              </button>
            </div>
          </div>

          {/* Single #F5F6F8 rounded-[20px] bento container */}
          <div className="mt-8 rounded-[20px] border border-[#EAECEF] bg-[#F5F6F8] p-5 sm:p-8">
            {featureTab === 'daily_feed' ? (
              <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
                {/* Left card: Verified daily matches + mini visual flow diagram */}
                <div className="flex flex-col justify-between rounded-2xl border border-[#EAECEF] bg-white p-6">
                  <div>
                    <h3 className="text-[18px] font-semibold tracking-[-0.02em] text-[#111315]">
                      Verified daily matches
                    </h3>
                    <p className="mt-2 text-[14px] leading-[1.6] text-[#6B7280]">
                      Sidequest reads your public stack, checks official portals every morning, and
                      filters out every closed or undated listing before it reaches your feed.
                    </p>
                  </div>

                  {/* Clean mini visual flow diagram */}
                  <div className="mt-6 rounded-xl border border-[#EAECEF] bg-[#F7F8FA] p-4">
                    <div className="flex flex-col items-center gap-2">
                      {PIPELINE_STEPS.map((step, idx) => (
                        <div key={step.label} className="flex w-full flex-col items-center">
                          <div className="flex w-full max-w-[300px] items-center justify-between rounded-lg border border-[#EAECEF] bg-white px-3 py-2 text-[12.5px]">
                            <span className="inline-flex items-center gap-2 font-medium text-[#111315]">
                              <span className="h-1.5 w-1.5 rounded-full bg-[#1D85FF]" />
                              {step.label}
                            </span>
                            <span className="text-[11.5px] text-[#6B7280]">{step.detail}</span>
                          </div>
                          {idx < PIPELINE_STEPS.length - 1 && (
                            <span className="h-2.5 w-px bg-[#D5D9E0]" aria-hidden="true" />
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Right card: mini opportunity card with eligibility checks + floating chip */}
                <div className="relative flex flex-col justify-center rounded-2xl border border-[#EAECEF] bg-white p-6">
                  <div className="rounded-2xl border border-[#EAECEF] bg-white p-5 shadow-[0_6px_20px_rgba(15,23,42,0.04)]">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <span className="inline-flex h-8 w-8 items-center justify-center rounded-[9px] border border-[#EAECEF] bg-[#EFF6FF] text-[11px] font-semibold text-[#1D6FE2]">
                          MB
                        </span>
                        <div>
                          <p className="text-[12px] text-[#6B7280]">Mozilla Builders</p>
                          <p className="text-[14px] font-semibold text-[#111315]">
                            Open AI Tooling Grant
                          </p>
                        </div>
                      </div>
                      <CategoryPill category="grant" />
                    </div>

                    <div className="mt-4 flex items-center justify-between rounded-xl bg-[#F7F8FA] px-3.5 py-2.5 text-[13px] tabular-nums">
                      <span className="font-semibold text-[#111315]">$50,000 non-dilutive</span>
                      <span className="text-[#6B7280]">Closes in 11 days</span>
                    </div>

                    <div className="mt-4 space-y-2">
                      {[
                        'Global eligibility verified on official portal',
                        'TypeScript / AI stack matches your public repos',
                        'No equity required · Non-dilutive micro-grant',
                      ].map((line) => (
                        <div
                          key={line}
                          className="flex items-center gap-2 text-[12.5px] text-[#374151]"
                        >
                          <span className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-[#ECFDF3] text-[#15803D]">
                            <Check className="h-2.5 w-2.5" />
                          </span>
                          <span>{line}</span>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Green floating confirmation chip */}
                  <div className="mt-4 self-end">
                    <span
                      className="inline-flex items-center gap-1.5 rounded-xl border border-[#EAECEF] bg-white px-3.5 py-2 text-[12px] font-medium text-[#15803D]"
                      style={{ boxShadow: 'var(--shadow-float)' }}
                    >
                      <ShieldCheck className="h-3.5 w-3.5" />
                      <span>Expired links removed automatically</span>
                    </span>
                  </div>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
                {/* Left card: 1-click Deep Prep Brief */}
                <div className="flex flex-col justify-between rounded-2xl border border-[#EAECEF] bg-white p-6">
                  <div>
                    <h3 className="text-[18px] font-semibold tracking-[-0.02em] text-[#111315]">
                      1-click Deep Prep Brief
                    </h3>
                    <p className="mt-2 text-[14px] leading-[1.6] text-[#6B7280]">
                      Researches past winners, judging criteria, and maps your exact repos to the
                      sponsor&apos;s rubric.
                    </p>
                  </div>

                  <div className="mt-6 space-y-2.5">
                    {[
                      {
                        icon: Sparkles,
                        title: 'Past winners & selection signals',
                        desc: 'Extracts what reviewers actually reward for this specific cohort.',
                      },
                      {
                        icon: GitBranch,
                        title: 'Repo-to-rubric mapping',
                        desc: 'Highlights which public project and milestone to lead with.',
                      },
                      {
                        icon: FileText,
                        title: 'Saved permanently to the opportunity',
                        desc: 'Generate once (~100 credits), reopen anytime at zero cost.',
                      },
                    ].map((item) => (
                      <div
                        key={item.title}
                        className="flex items-start gap-3 rounded-xl border border-[#EAECEF] bg-[#F7F8FA] p-3.5"
                      >
                        <span className="mt-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-white text-[#1D85FF] border border-[#EAECEF]">
                          <item.icon className="h-3.5 w-3.5" />
                        </span>
                        <div>
                          <p className="text-[13px] font-medium text-[#111315]">{item.title}</p>
                          <p className="text-[12px] text-[#6B7280]">{item.desc}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Right card: mini UI preview of a generated brief */}
                <div className="relative flex flex-col justify-center rounded-2xl border border-[#EAECEF] bg-white p-6">
                  <div className="rounded-2xl border border-[#EAECEF] bg-white p-5 shadow-[0_6px_20px_rgba(15,23,42,0.04)]">
                    <div className="flex items-center justify-between border-b border-[#F1F3F5] pb-3">
                      <span className="text-[13px] font-semibold text-[#111315]">
                        Deep Prep Brief
                      </span>
                      <span className="rounded-full bg-[#EFF6FF] px-2.5 py-0.5 text-[11px] font-medium text-[#1D6FE2]">
                        Tailored to your profile
                      </span>
                    </div>

                    <div className="mt-4 space-y-3.5">
                      <div className="rounded-xl bg-[#F7F8FA] p-3.5">
                        <p className="text-[11px] font-medium uppercase tracking-[0.04em] text-[#6B7280]">
                          Recommended angle
                        </p>
                        <p className="mt-1 text-[13px] leading-[1.5] text-[#111315]">
                          Lead with measurable local-first latency benchmarks and zero-config setup
                          for independent developers.
                        </p>
                      </div>

                      <div className="rounded-xl border border-[#EAECEF] p-3.5">
                        <p className="text-[11px] font-medium uppercase tracking-[0.04em] text-[#6B7280]">
                          Repo to lead with
                        </p>
                        <p className="mt-1 text-[13px] font-medium text-[#111315]">
                          github.com/maya-chen/local-agent-kit
                        </p>
                        <p className="mt-0.5 text-[12px] text-[#6B7280]">
                          Direct proof of shipped TypeScript developer tooling with active users.
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* Green floating confirmation chip */}
                  <div className="mt-4 self-end">
                    <span
                      className="inline-flex items-center gap-1.5 rounded-xl border border-[#EAECEF] bg-white px-3.5 py-2 text-[12px] font-medium text-[#15803D]"
                      style={{ boxShadow: 'var(--shadow-float)' }}
                    >
                      <Check className="h-3.5 w-3.5" />
                      <span>Copied to application</span>
                    </span>
                  </div>
                </div>
              </div>
            )}
          </div>
        </section>
      </main>

      {/* 6. Minimal Footer */}
      <footer id="credits" className="border-t border-[#EAECEF] bg-white">
        <div className="mx-auto flex max-w-[1080px] flex-col items-start justify-between gap-4 px-4 py-10 sm:flex-row sm:items-center sm:px-6">
          <div className="space-y-1.5">
            <div className="flex items-center gap-3">
              <BrandMark size="sm" />
              <span className="text-[12.5px] text-[#6B7280]">Powered by Context.dev OAuth</span>
            </div>
            <p className="text-[12.5px] text-[#6B7280]">
              Reads public profile links only. Disconnect anytime.
            </p>
          </div>
          <a
            href={primaryHref}
            className="inline-flex items-center gap-1.5 text-[13.5px] font-medium text-[#111315] transition-colors hover:text-[#1D85FF]"
          >
            <span>{isReadyUser ? 'Open your feed' : 'Connect with Context.dev'}</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </a>
        </div>
      </footer>
    </div>
  );
}
