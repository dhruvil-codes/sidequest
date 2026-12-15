import { useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { MAX_PENDING_URLS } from '../../../shared/types';
import { Add, Icon, Link as LinkIcon } from '@/components/quartz/icon';
import { Alert, AlertDescription, AlertTitle } from '@/components/quartz/ui/alert';
import { Badge } from '@/components/quartz/ui/badge';
import { Button } from '@/components/quartz/ui/button';
import { Chip, ChipButton, ChipGroup } from '@/components/quartz/ui/chip';
import { Input } from '@/components/quartz/ui/input';
import { BrandMark } from '../components/BrandMark';
import { ContextDevLogo } from '../components/ContextDevLogo';
import { useSession } from '../context/SessionContext';
import {
  ApiClientError,
  detectSourceKindFromUrl,
  prepareContextOAuth,
  SOURCE_KIND_LABELS,
} from '../lib/api';

const SESSION_URLS_KEY = 'sidequest_hero_pending_urls';

const EXAMPLE_LINKS = [
  { label: 'github.com/maya-chen', value: 'https://github.com/maya-chen' },
  { label: 'x.com/mayabuilds', value: 'https://x.com/mayabuilds' },
  { label: 'linkedin.com/in/maya-chen-dev', value: 'https://linkedin.com/in/maya-chen-dev' },
];

const WORKFLOW_STEPS = [
  {
    index: '01',
    title: 'Multi-source builder extraction',
    body: 'Context.dev reads your GitHub repositories, X posts, LinkedIn roles, and portfolio to pull active startups, shipping history, and technical stack.',
  },
  {
    index: '02',
    title: 'Live Builder-to-Opportunity graph',
    body: 'Every matched grant, credit program, hackathon, fellowship, or bounty links back to the exact repo, venture, or skill that qualified you.',
  },
  {
    index: '03',
    title: 'Verified deadlines & in-thread prep',
    body: 'Expired calls are dropped before you see them. Open official applications directly or generate a 100-credit Deep Prep Brief right inside chat.',
  },
];

function formatUrlLabel(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(withScheme);
    const host = parsed.hostname.replace(/^www\./, '');
    const path = parsed.pathname === '/' ? '' : parsed.pathname.replace(/\/+$/, '');
    const combined = `${host}${path}`;
    return combined.length > 36 ? `${combined.slice(0, 35)}...` : combined;
  } catch {
    return trimmed;
  }
}

export function LandingPage() {
  const { authenticated, loading: sessionLoading } = useSession();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const inputRef = useRef<HTMLInputElement>(null);

  const [inputValue, setInputValue] = useState('');
  const [queuedUrls, setQueuedUrls] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const authNotice = useMemo(() => {
    if (searchParams.get('declined') === '1') {
      return 'Context.dev sign-in was canceled. Your links are still here whenever you want to try again.';
    }
    const authError = searchParams.get('auth_error');
    if (authError === 'invalid_state') {
      return 'Your sign-in session expired before returning from Context.dev. Submit your links to start a fresh connection.';
    }
    if (authError) {
      return 'Context.dev sign-in did not complete. Check your links and try connecting again.';
    }
    return null;
  }, [searchParams]);

  // Restore entered URLs after a declined or interrupted OAuth redirect
  useEffect(() => {
    try {
      const saved = sessionStorage.getItem(SESSION_URLS_KEY);
      if (!saved) return;
      const parsed = JSON.parse(saved) as unknown;
      if (Array.isArray(parsed)) {
        const clean = parsed.filter((item): item is string => typeof item === 'string' && item.trim().length > 0);
        if (clean.length === 1) {
          setInputValue(clean[0]);
        } else if (clean.length > 1) {
          setQueuedUrls(clean.slice(0, MAX_PENDING_URLS));
        }
      }
    } catch {
      // Ignore storage failures
    }
  }, []);

  const showAddMore = inputValue.trim().length > 0 || queuedUrls.length > 0;
  const canAddMore = queuedUrls.length < MAX_PENDING_URLS;

  const persistPendingUrls = (urls: string[]) => {
    try {
      sessionStorage.setItem(SESSION_URLS_KEY, JSON.stringify(urls));
    } catch {
      // Ignore storage failures
    }
  };

  const addCurrentInputAsChip = (): boolean => {
    const candidate = inputValue.trim();
    if (!candidate) return false;
    if (queuedUrls.length >= MAX_PENDING_URLS) {
      setErrorMessage(`You can attach up to ${MAX_PENDING_URLS} links at once.`);
      return false;
    }
    const normalizedKey = candidate.toLowerCase().replace(/^https?:\/\//, '').replace(/\/+$/, '');
    const duplicate = queuedUrls.some(
      (u) => u.toLowerCase().replace(/^https?:\/\//, '').replace(/\/+$/, '') === normalizedKey
    );
    if (duplicate) {
      setInputValue('');
      setErrorMessage(null);
      inputRef.current?.focus();
      return true;
    }
    const next = [...queuedUrls, candidate];
    setQueuedUrls(next);
    setInputValue('');
    setErrorMessage(null);
    persistPendingUrls(next);
    inputRef.current?.focus();
    return true;
  };

  const handleRemoveUrl = (urlToRemove: string) => {
    const next = queuedUrls.filter((u) => u !== urlToRemove);
    setQueuedUrls(next);
    persistPendingUrls(next);
  };

  const handleExampleClick = (exampleUrl: string) => {
    setErrorMessage(null);
    if (!inputValue.trim() && queuedUrls.length === 0) {
      setInputValue(exampleUrl);
      inputRef.current?.focus();
      return;
    }
    const combined = [...queuedUrls];
    if (inputValue.trim()) {
      combined.push(inputValue.trim());
      setInputValue('');
    }
    if (!combined.includes(exampleUrl) && combined.length < MAX_PENDING_URLS) {
      combined.push(exampleUrl);
    }
    setQueuedUrls(combined);
    persistPendingUrls(combined);
    inputRef.current?.focus();
  };

  const handleInputKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === ',' && inputValue.trim()) {
      event.preventDefault();
      addCurrentInputAsChip();
    }
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setErrorMessage(null);

    const collected = [...queuedUrls];
    const current = inputValue.trim();
    if (current) {
      collected.push(current);
    }

    if (collected.length === 0) {
      setErrorMessage('Enter a public GitHub, X, LinkedIn, portfolio, or startup URL to scan.');
      inputRef.current?.focus();
      return;
    }

    if (collected.length > MAX_PENDING_URLS) {
      setErrorMessage(`Please keep your initial scan to ${MAX_PENDING_URLS} links or fewer.`);
      return;
    }

    persistPendingUrls(collected);
    setSubmitting(true);

    try {
      const response = await prepareContextOAuth(collected);
      try {
        sessionStorage.removeItem(SESSION_URLS_KEY);
      } catch {
        // Ignore storage failures
      }
      if (response.alreadyAuthenticated || response.redirectTo.startsWith('/workspace')) {
        navigate(response.redirectTo);
      } else {
        window.location.assign(response.redirectTo);
      }
    } catch (err) {
      if (err instanceof ApiClientError) {
        setErrorMessage(err.message);
      } else {
        setErrorMessage('Could not validate that link. Enter a public https:// profile URL.');
      }
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-dvh bg-page text-text-1 flex flex-col">
      {/* Minimal 56px editorial topbar */}
      <header className="sticky top-0 z-20 h-14 border-b border-hair bg-page">
        <div className="mx-auto flex h-full max-w-6xl items-center justify-between gap-4 px-5 sm:px-8">
          <Link
            to="/"
            className="inline-flex items-center focus-visible:focus-ring rounded-inner"
            aria-label="Sidequest home"
          >
            <BrandMark variant="lockup" size="md" />
          </Link>

          <nav aria-label="Landing navigation" className="flex items-center gap-2 sm:gap-4">
            <a
              href="#how-it-works"
              className="hidden sm:inline-flex type-label text-text-2 hover:text-text-1 transition-colors px-2 py-1 rounded-inner focus-visible:focus-ring"
            >
              How it works
            </a>
            <a
              href="#sources"
              className="hidden sm:inline-flex type-label text-text-2 hover:text-text-1 transition-colors px-2 py-1 rounded-inner focus-visible:focus-ring"
            >
              Sources
            </a>
            {!sessionLoading && authenticated ? (
              <Button
                variant="secondary"
                size="sm"
                nativeButton={false}
                role="link"
                data-testid="topbar-workspace-link"
                render={<Link to="/workspace" />}
              >
                Open workspace
              </Button>
            ) : (
              <Button
                variant="secondary"
                size="sm"
                nativeButton={false}
                role="link"
                className="context-connect-btn"
                data-testid="topbar-signin-button"
                render={<a href="/auth/context/start" />}
              >
                <ContextDevLogo className="h-3 w-auto" />
                <span>Sign in</span>
              </Button>
            )}
          </nav>
        </div>
      </header>

      <main className="flex-1">
        <div className="mx-auto max-w-6xl lg:border-x lg:border-hair">
          {/* Editorial Hero Canvas */}
          <section className="border-b border-hair px-5 pt-14 pb-16 sm:px-10 sm:pt-20 sm:pb-20">
            <div className="max-w-3xl space-y-6">
              <h1 className="type-display sm:type-display-lg text-text-1 tracking-display sq-display-optical">
                Drop your links. Map live grants, credits, and fellowships.
              </h1>
              <p className="type-body-lg text-text-2 max-w-2xl">
                Sidequest scrapes your GitHub, X, LinkedIn, or portfolio through Context.dev,
                connects your startups and stack to verified open opportunities, and drafts
                applications in one conversational workspace.
              </p>

              {/* Single Universal Link Input + Progressive Multi-Link Reveal */}
              <form
                onSubmit={(e) => {
                  void handleSubmit(e);
                }}
                className="space-y-3 pt-2"
                noValidate
              >
                <div className="flex flex-col gap-3 sm:flex-row sm:items-stretch">
                  <div className="flex-1 min-w-0">
                    <label htmlFor="hero-url-input" className="sr-only">
                      Enter your portfolio or GitHub link
                    </label>
                    <Input
                      ref={inputRef}
                      id="hero-url-input"
                      data-testid="hero-url-input"
                      size="lg"
                      type="url"
                      value={inputValue}
                      onValueChange={(val) => {
                        setInputValue(val);
                        if (errorMessage) setErrorMessage(null);
                      }}
                      onKeyDown={handleInputKeyDown}
                      placeholder="Enter your portfolio or GitHub link"
                      prefix={<Icon icon={LinkIcon} size={16} />}
                      aria-invalid={Boolean(errorMessage) || undefined}
                      autoComplete="url"
                    />
                  </div>
                  <Button
                    type="submit"
                    variant="primary"
                    size="lg"
                    arrow
                    pending={submitting}
                    pendingLabel="Connecting..."
                    className="context-connect-btn shrink-0"
                    data-testid="hero-submit-button"
                  >
                    <ContextDevLogo className="h-3.5 w-auto" />
                    <span>
                      {authenticated ? 'Scan with Context.dev' : 'Connect with Context.dev'}
                    </span>
                  </Button>
                </div>

                {/* Queued multi-URL chips + quiet "+ Add X, LinkedIn, or another link" reveal */}
                {showAddMore && (
                  <div
                    className="flex flex-wrap items-center gap-2 pt-1"
                    data-motion="reveal"
                    data-testid="hero-multi-url-bar"
                  >
                    {queuedUrls.length > 0 && (
                      <ChipGroup>
                        {queuedUrls.map((url) => {
                          const kind = detectSourceKindFromUrl(url);
                          return (
                            <Chip
                              key={url}
                              size="sm"
                              onRemove={() => handleRemoveUrl(url)}
                              removeLabel={`Remove ${formatUrlLabel(url)}`}
                              focusAfterEmpty={inputRef}
                              data-testid="hero-queued-url-chip"
                            >
                              <span className="inline-flex items-center gap-1.5">
                                <span className="text-text-3">{SOURCE_KIND_LABELS[kind]}</span>
                                <span>{formatUrlLabel(url)}</span>
                              </span>
                            </Chip>
                          );
                        })}
                      </ChipGroup>
                    )}

                    {canAddMore && inputValue.trim().length > 0 && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          addCurrentInputAsChip();
                        }}
                        data-testid="hero-add-link-button"
                      >
                        <Icon icon={Add} size={12} />
                        <span>Add X, LinkedIn, or another link</span>
                      </Button>
                    )}

                    {queuedUrls.length > 0 && (
                      <span className="type-body-sm text-text-3 data">
                        {queuedUrls.length}/{MAX_PENDING_URLS} links attached
                      </span>
                    )}
                  </div>
                )}

                {errorMessage && (
                  <Alert status="fail" size="sm" data-testid="hero-url-error">
                    <AlertTitle>Check your link</AlertTitle>
                    <AlertDescription>{errorMessage}</AlertDescription>
                  </Alert>
                )}

                {authNotice && !errorMessage && (
                  <Alert status="warn" size="sm" data-testid="hero-auth-notice">
                    <AlertTitle>Connection not completed</AlertTitle>
                    <AlertDescription>{authNotice}</AlertDescription>
                  </Alert>
                )}

                {/* Quiet example prefills */}
                <div className="flex flex-wrap items-center gap-2 pt-2">
                  <span className="type-body-sm text-text-3">Try an example:</span>
                  <ChipGroup>
                    {EXAMPLE_LINKS.map((item) => (
                      <ChipButton
                        key={item.value}
                        size="xs"
                        onClick={() => handleExampleClick(item.value)}
                        data-testid={`hero-example-${detectSourceKindFromUrl(item.value)}`}
                      >
                        {item.label}
                      </ChipButton>
                    ))}
                  </ChipGroup>
                </div>
              </form>

              {/* Context.dev attribution bar */}
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2 pt-4 border-t border-hair type-body-sm text-text-2">
                <span className="inline-flex items-center gap-2">
                  <ContextDevLogo className="h-3 w-auto context-brand-mark" />
                  <span>Powered by your Context.dev OAuth credits</span>
                </span>
                <span className="text-text-3" aria-hidden="true">
                  /
                </span>
                <span>Live deadline gate drops expired calls</span>
                <span className="text-text-3" aria-hidden="true">
                  /
                </span>
                <span>Direct verified application links</span>
              </div>
            </div>
          </section>

          {/* How it works — 3-column architectural hairline strip */}
          <section id="how-it-works" className="border-b border-hair">
            <div className="grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-hair">
              {WORKFLOW_STEPS.map((step) => (
                <div key={step.index} className="p-6 sm:p-8 space-y-2.5">
                  <div className="type-label-sm text-text-3 data">{step.index}</div>
                  <h2 className="type-heading-xs text-text-1">{step.title}</h2>
                  <p className="type-body text-text-2">{step.body}</p>
                </div>
              ))}
            </div>
          </section>

          {/* Sources & verified opportunity categories */}
          <section id="sources" className="px-5 py-10 sm:px-10 sm:py-12">
            <div className="grid grid-cols-1 gap-8 md:grid-cols-2">
              <div className="space-y-3">
                <h2 className="type-heading-xs text-text-1">Profile sources Sidequest reads</h2>
                <p className="type-body text-text-2">
                  Start with one link and paste more in chat anytime. Sidequest merges signals
                  across every public profile you attach.
                </p>
                <div className="flex flex-wrap gap-2 pt-1">
                  <Badge variant="outline">GitHub</Badge>
                  <Badge variant="outline">X / Twitter</Badge>
                  <Badge variant="outline">LinkedIn</Badge>
                  <Badge variant="outline">Personal Portfolio</Badge>
                  <Badge variant="outline">Startup Site</Badge>
                </div>
              </div>

              <div className="space-y-3">
                <h2 className="type-heading-xs text-text-1">Verified open opportunity kinds</h2>
                <p className="type-body text-text-2">
                  Every opportunity is live-scraped and checked against today&apos;s UTC date so
                  closed deadlines never enter your graph.
                </p>
                <div className="flex flex-wrap gap-2 pt-1">
                  <Badge kind="run">Grant</Badge>
                  <Badge kind="agent">Startup Credits</Badge>
                  <Badge kind="deploy">Hackathon</Badge>
                  <Badge kind="key">Fellowship</Badge>
                  <Badge kind="model">Bounty</Badge>
                </div>
              </div>
            </div>
          </section>
        </div>
      </main>

      <footer className="border-t border-hair bg-page">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-5 py-5 sm:px-8">
          <BrandMark variant="lockup" size="sm" className="text-text-2" />
          <p className="type-body-sm text-text-3">
            Live non-dilutive discovery for software builders via Context.dev.
          </p>
        </div>
      </footer>
    </div>
  );
}
