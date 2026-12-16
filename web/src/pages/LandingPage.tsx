import { Link, useSearchParams } from 'react-router-dom';
import {
  Alert,
  AlertClose,
  AlertDescription,
} from '@/components/quartz/ui/alert';
import { Button } from '@/components/quartz/ui/button';
import { BrandMark } from '../components/BrandMark';
import { ContextDevLogo } from '../components/ContextDevLogo';
import { HeroShowcase } from '../components/HeroShowcase';
import { LandingBentoGrid } from '../components/LandingBentoGrid';
import { LandingDevinFlow } from '../components/LandingDevinFlow';
import { SourceLogosStrip } from '../components/SourceLogosStrip';
import { useSession } from '../context/SessionContext';

const CREDIT_BREAKDOWN = [
  {
    figure: '1,000',
    label: 'Free monthly credits',
    detail: 'Included on every Context.dev developer account. No subscription fee.',
  },
  {
    figure: '~37',
    label: 'Credits per workspace scan',
    detail: 'Reads up to 5 public links, verifies deadlines in UTC, and maps live calls.',
  },
  {
    figure: '11',
    label: 'Credits per Fast Prep Brief',
    detail: 'Instant fit analysis, positioning, and draft opener (100 cr Ultra Deep Research optional).',
  },
  {
    figure: '0',
    label: 'Credits for cached revisits',
    detail: 'Saved briefs, readiness audits, and filtered views stay free forever. Zero API keys.',
  },
];

export function LandingPage() {
  const { authenticated, account } = useSession();
  const [searchParams, setSearchParams] = useSearchParams();

  const declined = searchParams.get('declined') === '1';
  const authError = searchParams.get('auth_error');
  const isReadyUser = authenticated && Boolean(account?.onboarded);
  const primaryHref = isReadyUser ? '/workspace' : '/auth/context/start';
  const heroButtonProps = {
    variant: 'primary',
    size: 'lg',
    arrow: true,
    nativeButton: false,
    role: 'link',
    className: 'sq-hero-action gap-2',
  } as const;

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
        <div className="mx-auto flex h-(--topbar) max-w-(--container) items-center justify-between px-(--gutter-sm) sm:px-(--gutter) lg:px-12">
          <Link to="/" className="rounded-soft">
            <BrandMark />
          </Link>

          <div className="flex items-center gap-5">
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

            <span aria-hidden="true" className="sq-nav-divider hidden md:block" />

            <div>
              {isReadyUser ? (
                <Button
                  variant="secondary"
                  size="sm"
                  nativeButton={false}
                  role="link"
                  className="context-connect-btn gap-1.5"
                  data-testid="nav-signin-cta"
                  render={<Link to="/workspace" />}
                >
                  <ContextDevLogo className="h-3 w-auto" />
                  <span>Open workspace</span>
                </Button>
              ) : (
                <Button
                  variant="secondary"
                  size="sm"
                  nativeButton={false}
                  role="link"
                  className="context-connect-btn gap-1.5"
                  data-testid="nav-signin-cta"
                  render={<a href="/auth/context/start" />}
                >
                  <ContextDevLogo className="h-3 w-auto" />
                  <span>Sign in</span>
                </Button>
              )}
            </div>
          </div>
        </div>
      </header>

      {/* Architectural outer hatched gutters + framed editorial column */}
      <main className="sq-editorial-canvas">
        <div className="mx-auto max-w-(--container) bg-page lg:border-x lg:border-hair">
          {/* Dismissible inline auth notice */}
          {(declined || authError) && (
            <div className="border-b border-hair px-(--gutter-sm) py-4 sm:px-10 lg:px-12">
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

          {/* 3. Exact Confirmed Left-Aligned Editorial Hero Copy Block */}
          <section className="border-b border-hair px-(--gutter-sm) pt-10 pb-9 sm:px-10 sm:pt-12 sm:pb-10 lg:px-12 lg:pt-14 lg:pb-11">
            <div className="max-w-5xl text-start">
              <h1 className="type-display text-text-1 sm:type-display-lg">
                Grants, credits, and hackathons
                <br />
                <span>matched to what you build</span>
              </h1>

              <p className="sq-hero-subtitle mt-4 type-body-lg text-text-2">
                Paste your GitHub or portfolio. Sidequest scans the live web every morning, verifies
                deadlines, and preps your applications in one click.
              </p>

              <div className="mt-6 flex flex-wrap items-center gap-3">
                <Button
                  {...heroButtonProps}
                  data-testid="hero-primary-cta"
                  render={<a href={primaryHref} />}
                >
                  <ContextDevLogo className="h-3.5 w-auto" />
                  <span>{isReadyUser ? 'Open workspace' : 'Connect with Context.dev'}</span>
                </Button>

                <Button {...heroButtonProps} render={<a href="#how-it-works" />}>
                  <span>See how it works</span>
                </Button>
              </div>

              <p
                className="mt-3 type-body-sm text-text-2"
                data-testid="hero-signup-helper"
              >
                New to Context.dev? Create a free account in 30s, 1,000 monthly credits, no card.
              </p>

              <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-1.5 type-body-sm text-text-3 data">
                <span>Free forever</span>
                <span>1,000 free monthly Context.dev credits</span>
                <span>No API keys</span>
              </div>
            </div>
          </section>

          {/* 4. Exact Confirmed Full-Width Framed Hero Showcase Stage */}
          <section aria-label="Sidequest interactive preview" className="border-b border-hair">
            <HeroShowcase ctaHref={primaryHref} isReadyUser={isReadyUser} />
          </section>

          {/* 5. Exact Confirmed Real Builder Ecosystem Sources Strip */}
          <SourceLogosStrip />

          {/* 6. Section 2: Devin.ai-style 01 / 02 / 03 Alternating Visual Showcase Flow */}
          <LandingDevinFlow primaryHref={primaryHref} />

          {/* 7. Section 3: 6-Card Asymmetric Animated-SVG Bento Grid */}
          <LandingBentoGrid />

          {/* 8. Section 4: Credits & Transparency Strip */}
          <section id="credits" data-testid="landing-credits" className="border-b border-hair">
            <div className="px-(--gutter-sm) pt-14 pb-10 sm:px-10 sm:pt-16 lg:px-12">
              <div className="flex flex-wrap items-center gap-2 type-label-sm text-text-2">
                <ContextDevLogo className="context-brand-mark h-3.5 w-auto" />
                <span>BYO Context.dev credits</span>
              </div>
              <h2 className="mt-2.5 max-w-2xl type-heading-lg text-text-1 sm:type-display">
                Transparent usage on your own Context.dev allowance
              </h2>
              <p className="mt-3 max-w-2xl type-body-lg text-text-2">
                Sidequest never charges a subscription or stores an API key. Connect with
                Context.dev OAuth and pay only when you trigger a live scan or Deep Prep Brief.
              </p>
            </div>

            <div className="sq-credits-grid">
              {CREDIT_BREAKDOWN.map((item) => (
                <div key={item.label} className="sq-credit-cell">
                  <div className="type-stat-lg text-text-1 data">{item.figure}</div>
                  <div className="mt-2 type-label text-text-1">{item.label}</div>
                  <p className="mt-1.5 type-body-sm text-text-2">{item.detail}</p>
                </div>
              ))}
            </div>
          </section>

          {/* 9. Closing CTA Band */}
          <section className="sq-closing-band px-(--gutter-sm) py-16 sm:px-10 sm:py-20 lg:px-12">
            <div className="flex flex-col items-start justify-between gap-6 md:flex-row md:items-center">
              <div className="max-w-xl">
                <h2 className="type-heading-lg text-text-1 sm:type-display">
                  Ready to see what your code qualifies for?
                </h2>
                <p className="mt-2.5 type-body-lg text-text-2">
                  Connect once with Context.dev to map your GitHub, X, and portfolio to open
                  non-dilutive funding in under a minute.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <Button
                  variant="secondary"
                  size="lg"
                  arrow
                  nativeButton={false}
                  role="link"
                  className="context-connect-btn gap-2"
                  data-testid="closing-primary-cta"
                  render={<a href={primaryHref} />}
                >
                  <ContextDevLogo className="h-3.5 w-auto" />
                  <span>{isReadyUser ? 'Open workspace' : 'Connect with Context.dev'}</span>
                </Button>
              </div>
            </div>
          </section>
        </div>
      </main>

      {/* 10. Editorial Footer */}
      <footer className="border-t border-hair bg-page">
        <div className="mx-auto flex max-w-(--container) flex-col items-start justify-between gap-6 px-(--gutter-sm) py-10 sm:flex-row sm:items-center sm:px-(--gutter) lg:px-12">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-3">
              <BrandMark size="sm" />
              <span className="inline-flex items-center gap-1.5 type-body-sm text-text-2">
                <ContextDevLogo className="context-brand-mark h-3 w-auto" />
                <span>Powered by Context.dev OAuth</span>
              </span>
            </div>
            <p className="type-body-sm text-text-3">
              Reads public profile links only. Disconnect anytime.
            </p>
            <p className="type-body-sm text-text-3" data-testid="affiliate-disclosure">
              Sidequest participates in the Context.dev OAuth referral program and may earn a
              commission on paid Context.dev upgrades.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-5">
            <a
              href="#how-it-works"
              className="type-label-sm text-text-2 transition-colors duration-(--dur-fast) hover:text-text-1"
            >
              How it works
            </a>
            <a
              href="#sources"
              className="type-label-sm text-text-2 transition-colors duration-(--dur-fast) hover:text-text-1"
            >
              Sources
            </a>
            <a
              href="#credits"
              className="type-label-sm text-text-2 transition-colors duration-(--dur-fast) hover:text-text-1"
            >
              Credits
            </a>
            <Button
              variant="ghost"
              size="sm"
              nativeButton={false}
              role="link"
              render={<a href={primaryHref} />}
            >
              {isReadyUser ? 'Open workspace' : 'Sign in'}
            </Button>
          </div>
        </div>
      </footer>
    </div>
  );
}
