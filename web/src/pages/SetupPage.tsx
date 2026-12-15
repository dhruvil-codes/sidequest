import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import {
  Alert,
  AlertAction,
  AlertDescription,
  AlertTitle,
} from '@/components/quartz/ui/alert';
import { Button } from '@/components/quartz/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/quartz/ui/card';
import { Chip, ChipGroup } from '@/components/quartz/ui/chip';
import {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
  Form,
} from '@/components/quartz/ui/field';
import { Input } from '@/components/quartz/ui/input';
import {
  SegmentedControl,
  SegmentedControlItem,
} from '@/components/quartz/ui/segmented-control';
import { NativeSelect, NativeSelectOption } from '@/components/quartz/ui/select';
import { Status } from '@/components/quartz/ui/status';
import {
  BUILDER_STAGES,
  OPPORTUNITY_CATEGORIES,
  REGIONS,
  SCAN_STEP_LABELS,
  normalizeProfileUrl,
  type BuilderStage,
  type OpportunityCategory,
  type ScanStatusDTO,
  type ScanStepDTO,
} from '../../../shared/types';
import { BrandMark } from '../components/BrandMark';
import { CreditPill } from '../components/CreditPill';
import { ReconnectBanner } from '../components/ReconnectBanner';
import { useSession } from '../context/SessionContext';
import { ApiClientError, fetchSetupScanStatus, startSetupScan } from '../lib/api';
import { CATEGORY_KIND } from '../lib/categoryKind';
import { BUILDER_STAGE_LABELS, CATEGORY_PLURAL_LABELS } from '../lib/format';

function buildInitialSteps(): ScanStepDTO[] {
  return ([1, 2, 3, 4] as const).map((step) => ({
    step,
    label: SCAN_STEP_LABELS[step],
    state: step === 1 ? 'active' : 'pending',
  }));
}

function validateClientProfileUrl(raw: string): {
  valid: boolean;
  normalized: string;
  error: string | null;
} {
  const trimmed = raw.trim();
  if (!trimmed) {
    return {
      valid: false,
      normalized: '',
      error: 'Enter your GitHub, portfolio, or project URL.',
    };
  }
  const normalized = normalizeProfileUrl(trimmed);
  if (/^http:\/\//i.test(normalized)) {
    return {
      valid: false,
      normalized,
      error: 'Please use an https:// URL (insecure http:// links are not scanned).',
    };
  }
  try {
    const parsed = new URL(normalized);
    if (parsed.protocol !== 'https:') {
      return {
        valid: false,
        normalized,
        error: 'Enter a valid public https:// URL such as https://github.com/yourhandle.',
      };
    }
    if (!parsed.hostname.includes('.')) {
      return {
        valid: false,
        normalized,
        error: 'Enter a full domain name such as github.com/yourhandle.',
      };
    }
    return { valid: true, normalized, error: null };
  } catch {
    return {
      valid: false,
      normalized,
      error: 'Enter a valid URL such as github.com/yourhandle or https://yoursite.com.',
    };
  }
}

export function SetupPage() {
  const { loading, authenticated, account, usage, refreshSession, markNeedsReconnect } =
    useSession();
  const navigate = useNavigate();

  const [profileUrl, setProfileUrl] = useState('');
  const [opportunityTypes, setOpportunityTypes] = useState<OpportunityCategory[]>([
    ...OPPORTUNITY_CATEGORIES,
  ]);
  const [builderStage, setBuilderStage] = useState<BuilderStage>('solo_indie');
  const [region, setRegion] = useState<string>(REGIONS[0]);

  const [fieldError, setFieldError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [scanState, setScanState] = useState<ScanStatusDTO | null>(null);
  const [scanError, setScanError] = useState<string | null>(null);

  const pollTimerRef = useRef<number | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (pollTimerRef.current !== null) {
        window.clearTimeout(pollTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!authenticated) return;
    let active = true;
    void fetchSetupScanStatus()
      .then((status) => {
        if (!active) return;
        if (status.status === 'running') {
          setScanState(status);
          schedulePoll();
        }
      })
      .catch(() => {
        // Ignore initial status probe errors
      });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authenticated]);

  const schedulePoll = () => {
    if (pollTimerRef.current !== null) {
      window.clearTimeout(pollTimerRef.current);
    }
    pollTimerRef.current = window.setTimeout(() => {
      void pollOnce();
    }, 300);
  };

  const pollOnce = async () => {
    try {
      const status = await fetchSetupScanStatus();
      if (!mountedRef.current) return;
      setScanState(status);

      if (status.status === 'completed') {
        await refreshSession();
        window.setTimeout(() => {
          if (mountedRef.current) {
            navigate('/feed', { replace: true });
          }
        }, 350);
        return;
      }

      if (status.status === 'failed') {
        setScanError(
          status.errorMessage || 'We could not complete your initial scan. Please try again.'
        );
        setSubmitting(false);
        return;
      }

      if (status.status === 'running') {
        schedulePoll();
      }
    } catch (err) {
      if (!mountedRef.current) return;
      if (err instanceof ApiClientError && err.needsReconnect) {
        markNeedsReconnect();
      }
      setScanError(
        err instanceof Error
          ? err.message
          : 'Connection lost while checking scan progress. Please try again.'
      );
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-dvh items-center justify-center">
        <Status status="running">Loading workspace</Status>
      </div>
    );
  }

  if (!authenticated) {
    return <Navigate to="/" replace />;
  }

  const toggleCategory = (cat: OpportunityCategory) => {
    setFieldError(null);
    setOpportunityTypes((prev) => {
      if (prev.includes(cat)) {
        if (prev.length === 1) return prev;
        return prev.filter((item) => item !== cat);
      }
      return [...prev, cat];
    });
  };

  const normalizedPreview =
    profileUrl.trim() && !/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(profileUrl.trim())
      ? normalizeProfileUrl(profileUrl)
      : null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFieldError(null);
    setScanError(null);

    const check = validateClientProfileUrl(profileUrl);
    if (!check.valid) {
      setFieldError(check.error);
      return;
    }

    if (opportunityTypes.length === 0) {
      setFieldError('Select at least one opportunity type to monitor.');
      return;
    }

    setSubmitting(true);
    setScanState({
      status: 'running',
      step: 1,
      steps: buildInitialSteps(),
      resultCount: 0,
      filteredExpiredCount: 0,
      errorMessage: null,
    });

    try {
      const resp = await startSetupScan({
        profileUrl: check.normalized,
        opportunityTypes,
        builderStage,
        region,
      });

      if (!mountedRef.current) return;
      setScanState(resp.scan);

      if (resp.scan.status === 'completed') {
        await refreshSession();
        window.setTimeout(() => {
          if (mountedRef.current) {
            navigate('/feed', { replace: true });
          }
        }, 350);
      } else if (resp.scan.status === 'failed') {
        setScanError(
          resp.scan.errorMessage || 'We could not finish building your feed. Please try again.'
        );
        setSubmitting(false);
      } else {
        schedulePoll();
      }
    } catch (err) {
      if (!mountedRef.current) return;
      if (err instanceof ApiClientError && err.needsReconnect) {
        markNeedsReconnect();
      }
      setScanState(null);
      setScanError(
        err instanceof Error ? err.message : 'Unable to start the discovery scan. Please try again.'
      );
      setSubmitting(false);
    }
  };

  const resetErrorAndRetry = () => {
    setScanError(null);
    setScanState(null);
    setSubmitting(false);
  };

  const isScanningView = scanState !== null && !scanError;

  return (
    <div className="min-h-dvh text-text-1">
      <header className="sticky top-0 z-10 border-b border-hair bg-page">
        <div className="mx-auto flex h-(--topbar) max-w-(--container) items-center justify-between px-(--gutter-sm) sm:px-(--gutter)">
          <Link to={account?.onboarded ? '/feed' : '/'} className="rounded-soft">
            <BrandMark />
          </Link>
          <div className="flex items-center gap-2">
            <CreditPill usage={usage} />
            {account?.onboarded && (
              <Button
                variant="secondary"
                size="sm"
                nativeButton={false}
                role="link"
                render={<Link to="/feed" />}
              >
                Back to feed
              </Button>
            )}
          </div>
        </div>
      </header>

      <ReconnectBanner show={Boolean(account?.needsReconnect)} />

      <main className="mx-auto max-w-xl px-(--gutter-sm) py-10 sm:px-(--gutter) sm:py-16">
        <Card>
          <CardHeader className="block py-6">
            <CardTitle>
              <h1 className="type-heading-lg text-text-1">
                Tell Sidequest what you build,
                <br />
                <span className="text-text-3">and what to watch for</span>
              </h1>
            </CardTitle>
          </CardHeader>

          <CardContent className="gap-6">
            {scanError && (
              <Alert status="fail" data-testid="setup-error">
                <AlertTitle>Scan could not finish</AlertTitle>
                <AlertDescription>{scanError}</AlertDescription>
                <AlertAction>
                  <Button variant="secondary" size="sm" onClick={resetErrorAndRetry}>
                    Try again
                  </Button>
                </AlertAction>
              </Alert>
            )}

            {isScanningView ? (
              <div data-testid="setup-progress" data-motion="reveal" className="space-y-4">
                <div>
                  <p className="type-label text-text-1">
                    Building your personalized opportunity feed
                  </p>
                  <p className="mt-1 type-body-sm text-text-2">
                    Checking live official portals and removing any expired listings.
                  </p>
                </div>

                <ol aria-label="Scan progress" className="border-t border-hair">
                  {scanState.steps.map((step) => {
                    const statusValue =
                      step.state === 'done'
                        ? 'ok'
                        : step.state === 'active'
                          ? 'running'
                          : step.state === 'error'
                            ? 'fail'
                            : 'queued';

                    return (
                      <li
                        key={step.step}
                        data-step={step.step}
                        data-state={step.state}
                        className="rule-row flex items-center justify-between gap-4 py-3"
                      >
                        <span
                          className={
                            step.state === 'active' || step.state === 'done'
                              ? 'type-label text-text-1'
                              : step.state === 'error'
                                ? 'type-label text-fail-text'
                                : 'type-body-sm text-text-2'
                          }
                        >
                          {step.label}
                        </span>
                        <Status status={statusValue} />
                      </li>
                    );
                  })}
                </ol>

                {scanState.status === 'completed' && (
                  <div className="flex flex-wrap items-center gap-2 pt-1 type-body-sm text-text-1 data">
                    <Status status="ok">Ready</Status>
                    <span>
                      Found {scanState.resultCount} verified open opportunities
                      {scanState.filteredExpiredCount > 0
                        ? ` (${scanState.filteredExpiredCount} expired or closed filtered out)`
                        : ''}
                      . Opening your feed...
                    </span>
                  </div>
                )}
              </div>
            ) : (
              <Form onSubmit={handleSubmit} pending={submitting} noValidate>
                {/* 1. Public Profile URL */}
                <Field invalid={Boolean(fieldError)}>
                  <FieldLabel htmlFor="profile-url">1. Public profile URL</FieldLabel>
                  <Input
                    id="profile-url"
                    name="profileUrl"
                    type="text"
                    inputMode="url"
                    autoComplete="url"
                    required
                    value={profileUrl}
                    onChange={(e) => {
                      setProfileUrl(e.target.value);
                      if (fieldError) setFieldError(null);
                    }}
                    placeholder="https://github.com/yourhandle or https://yoursite.com"
                  />
                  {normalizedPreview && normalizedPreview.startsWith('https://') && !fieldError && (
                    <FieldDescription>
                      Will scan <code className="type-code-sm text-text-1">{normalizedPreview}</code>
                    </FieldDescription>
                  )}
                  {!normalizedPreview && !fieldError && (
                    <FieldDescription>
                      Public GitHub, personal site, or portfolio. No repository write access needed.
                    </FieldDescription>
                  )}
                  <FieldError
                    errors={fieldError ? [{ message: fieldError }] : undefined}
                  />
                </Field>

                {/* 2. Opportunity Types */}
                <div className="flex flex-col gap-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="type-label text-text-1">2. Opportunity types</span>
                    <span className="type-body-sm text-text-3 data">
                      {opportunityTypes.length} selected
                    </span>
                  </div>
                  <ChipGroup role="group" aria-label="Opportunity types">
                    {OPPORTUNITY_CATEGORIES.map((category) => {
                      const selected = opportunityTypes.includes(category);
                      return (
                        <Chip
                          key={category}
                          kind={CATEGORY_KIND[category]}
                          pressed={selected}
                          onPressedChange={() => toggleCategory(category)}
                        >
                          {CATEGORY_PLURAL_LABELS[category]}
                        </Chip>
                      );
                    })}
                  </ChipGroup>
                </div>

                {/* 3. Builder Stage */}
                <div className="flex flex-col gap-2">
                  <span className="type-label text-text-1">3. Builder stage</span>
                  <SegmentedControl
                    size="sm"
                    value={builderStage}
                    onValueChange={(value) => setBuilderStage(value as BuilderStage)}
                    aria-label="Builder stage"
                    className="sm:flex sm:w-full sm:*:flex-1"
                  >
                    {BUILDER_STAGES.map((stage) => (
                      <SegmentedControlItem key={stage} value={stage}>
                        {BUILDER_STAGE_LABELS[stage]}
                      </SegmentedControlItem>
                    ))}
                  </SegmentedControl>
                </div>

                {/* 4. Region / Eligibility */}
                <Field>
                  <FieldLabel htmlFor="builder-region">4. Region / eligibility</FieldLabel>
                  <NativeSelect
                    id="builder-region"
                    name="region"
                    value={region}
                    onChange={(e) => setRegion(e.target.value)}
                    className="w-full"
                  >
                    {REGIONS.map((item) => (
                      <NativeSelectOption key={item} value={item}>
                        {item}
                      </NativeSelectOption>
                    ))}
                  </NativeSelect>
                </Field>

                <div className="pt-2">
                  <Button
                    type="submit"
                    variant="primary"
                    size="lg"
                    arrow
                    pending={submitting}
                    pendingLabel="Building feed"
                    disabled={Boolean(account?.needsReconnect)}
                    data-testid="setup-submit-cta"
                    className="w-full"
                  >
                    Build my feed
                  </Button>
                </div>
              </Form>
            )}
          </CardContent>
        </Card>
      </main>
    </div>
  );
}
