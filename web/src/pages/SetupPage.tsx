import { AlertCircle, Check, Circle, Loader2 } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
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
import { SplitButton } from '../components/SplitButton';
import { useSession } from '../context/SessionContext';
import { ApiClientError, fetchSetupScanStatus, startSetupScan } from '../lib/api';
import { BUILDER_STAGE_LABELS, CATEGORY_PLURAL_LABELS } from '../lib/format';

function buildInitialSteps(): ScanStepDTO[] {
  return ([1, 2, 3, 4] as const).map((step) => ({
    step,
    label: SCAN_STEP_LABELS[step],
    state: step === 1 ? 'active' : 'pending',
  }));
}

function validateClientProfileUrl(raw: string): { valid: boolean; normalized: string; error: string | null } {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { valid: false, normalized: '', error: 'Enter your GitHub, portfolio, or project URL.' };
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
  const { loading, authenticated, account, usage, refreshSession, markNeedsReconnect } = useSession();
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

  // Check if a scan is already running when arriving on /setup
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
      <div className="flex min-h-screen items-center justify-center bg-white">
        <Loader2 className="h-5 w-5 animate-spin text-[#1D85FF]" />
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
        if (prev.length === 1) return prev; // Keep at least 1 selected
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
    <div className="min-h-screen bg-white text-[#111315]">
      {/* Minimal navbar */}
      <header className="sticky top-0 z-30 h-16 border-b border-[#EAECEF] bg-white/95 backdrop-blur-sm">
        <div className="mx-auto flex h-full max-w-[1080px] items-center justify-between px-4 sm:px-6">
          <Link to={account?.onboarded ? '/feed' : '/'} className="sq-focus rounded-md">
            <BrandMark />
          </Link>
          <div className="flex items-center gap-3">
            <CreditPill usage={usage} />
            {account?.onboarded && (
              <Link
                to="/feed"
                className="rounded-[10px] border border-[#EAECEF] bg-white px-3.5 py-1.5 text-[13px] font-medium text-[#374151] transition-colors hover:border-[#D5D9E0] hover:text-[#111315]"
              >
                Back to feed
              </Link>
            )}
          </div>
        </div>
      </header>

      <ReconnectBanner show={Boolean(account?.needsReconnect)} />

      <main className="mx-auto max-w-[660px] px-4 py-10 sm:px-6 sm:py-16">
        <div className="rounded-[20px] border border-[#EAECEF] bg-[#F7F8FA] p-3 sm:p-5">
          <div
            className="mx-auto max-w-[580px] rounded-[16px] border border-[#EAECEF] bg-white p-6 sm:p-8"
            style={{ boxShadow: 'var(--shadow-elevated)' }}
          >
            {/* Header */}
            <div>
              <p className="text-[12px] font-medium text-[#1D85FF]">1-step setup</p>
              <h1 className="mt-2 text-2xl font-medium leading-[1.14] tracking-[-0.03em] text-[#111315] sm:text-[32px]">
                Tell Sidequest what you build,
                <br />
                <span className="text-[#9499A3]">and what to watch for</span>
              </h1>
            </div>

            {/* Inline error banner */}
            {scanError && (
              <div
                role="alert"
                data-testid="setup-error"
                className="mt-6 rounded-xl border border-[#FECACA] bg-[#FEF2F2] p-4"
              >
                <div className="flex items-start gap-2.5 text-[13.5px] text-[#B91C1C]">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <div className="flex-1">
                    <p className="font-medium">Scan could not finish</p>
                    <p className="mt-1 text-[13px] text-[#991B1B]">{scanError}</p>
                  </div>
                </div>
                <div className="mt-3 flex justify-end">
                  <button
                    type="button"
                    onClick={resetErrorAndRetry}
                    className="rounded-[9px] border border-[#FCA5A5] bg-white px-3.5 py-1.5 text-[12.5px] font-medium text-[#B91C1C] transition-colors hover:bg-[#FEF2F2] cursor-pointer"
                  >
                    Try again
                  </button>
                </div>
              </div>
            )}

            {/* Live 4-step progress state */}
            {isScanningView ? (
              <div data-testid="setup-progress" className="mt-7 space-y-5">
                <div className="rounded-xl border border-[#EAECEF] bg-[#F7F8FA] p-4">
                  <p className="text-[13px] font-medium text-[#111315]">
                    Building your personalized opportunity feed
                  </p>
                  <p className="mt-0.5 text-[12.5px] text-[#6B7280]">
                    Checking live official portals and removing any expired listings.
                  </p>
                </div>

                <ol className="space-y-3" aria-label="Scan progress">
                  {scanState.steps.map((step) => {
                    const isDone = step.state === 'done';
                    const isActive = step.state === 'active';
                    const isErr = step.state === 'error';

                    return (
                      <li
                        key={step.step}
                        data-step={step.step}
                        data-state={step.state}
                        className={`flex items-center gap-3.5 rounded-xl border px-4 py-3 text-[13.5px] transition-colors ${
                          isActive
                            ? 'border-[#BFDBFE] bg-[#EFF6FF]/60 text-[#111315]'
                            : isDone
                              ? 'border-[#EAECEF] bg-white text-[#111315]'
                              : isErr
                                ? 'border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C]'
                                : 'border-[#EAECEF] bg-[#F7F8FA]/60 text-[#6B7280]'
                        }`}
                      >
                        <span className="shrink-0">
                          {isDone ? (
                            <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-[#ECFDF3] text-[#15803D]">
                              <Check className="h-3.5 w-3.5" />
                            </span>
                          ) : isActive ? (
                            <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-[#EFF6FF] text-[#1D85FF]">
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            </span>
                          ) : isErr ? (
                            <AlertCircle className="h-5 w-5 text-[#B91C1C]" />
                          ) : (
                            <Circle className="h-5 w-5 text-[#D5D9E0]" />
                          )}
                        </span>
                        <span className={isActive || isDone ? 'font-medium' : ''}>
                          {step.label}
                        </span>
                      </li>
                    );
                  })}
                </ol>

                {scanState.status === 'completed' && (
                  <div className="rounded-xl border border-[#BBF7D0] bg-[#ECFDF3] px-4 py-3 text-[13px] font-medium text-[#15803D] tabular-nums">
                    Found {scanState.resultCount} verified open opportunities
                    {scanState.filteredExpiredCount > 0
                      ? ` (${scanState.filteredExpiredCount} expired or closed filtered out)`
                      : ''}
                    . Opening your feed...
                  </div>
                )}
              </div>
            ) : (
              /* 1-Step Setup Form */
              <form onSubmit={handleSubmit} className="mt-7 space-y-6" noValidate>
                {/* 1. Public Profile URL */}
                <div>
                  <label
                    htmlFor="profile-url"
                    className="block text-[13px] font-medium text-[#111315]"
                  >
                    1. Public Profile URL
                  </label>
                  <input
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
                    className="sq-input mt-2 w-full rounded-[11px] border border-[#EAECEF] bg-white px-3.5 py-2.5 text-[14px] text-[#111315] placeholder:text-[#9499A3]"
                  />
                  {normalizedPreview && normalizedPreview.startsWith('https://') && !fieldError && (
                    <p className="mt-1.5 text-[12px] text-[#1D6FE2]">
                      Will scan <span className="font-medium">{normalizedPreview}</span>
                    </p>
                  )}
                  {!normalizedPreview && !fieldError && (
                    <p className="mt-1.5 text-[12px] text-[#6B7280]">
                      Public GitHub, personal site, or portfolio. No repository write access needed.
                    </p>
                  )}
                  {fieldError && (
                    <p role="alert" className="mt-1.5 text-[12.5px] font-medium text-[#B91C1C]">
                      {fieldError}
                    </p>
                  )}
                </div>

                {/* 2. Opportunity Types */}
                <div>
                  <div className="flex items-center justify-between">
                    <span className="text-[13px] font-medium text-[#111315]">
                      2. Opportunity Types
                    </span>
                    <span className="text-[12px] text-[#6B7280] tabular-nums">
                      {opportunityTypes.length} selected
                    </span>
                  </div>
                  <div className="mt-2.5 flex flex-wrap gap-2">
                    {OPPORTUNITY_CATEGORIES.map((category) => {
                      const selected = opportunityTypes.includes(category);
                      return (
                        <button
                          key={category}
                          type="button"
                          onClick={() => toggleCategory(category)}
                          aria-pressed={selected}
                          className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-[13px] font-medium transition-colors cursor-pointer sq-focus ${
                            selected
                              ? 'border-[#1D85FF]/30 bg-[#EFF6FF] text-[#1D6FE2]'
                              : 'border-[#EAECEF] bg-white text-[#6B7280] hover:border-[#D5D9E0] hover:text-[#111315]'
                          }`}
                        >
                          {selected && <Check className="h-3.5 w-3.5" />}
                          <span>{CATEGORY_PLURAL_LABELS[category]}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* 3. Builder Stage */}
                <div>
                  <span className="block text-[13px] font-medium text-[#111315]">
                    3. Builder Stage
                  </span>
                  <div
                    role="radiogroup"
                    aria-label="Builder stage"
                    className="mt-2.5 grid grid-cols-3 rounded-[12px] border border-[#EAECEF] bg-[#F5F6F8] p-1"
                  >
                    {BUILDER_STAGES.map((stage) => {
                      const active = builderStage === stage;
                      return (
                        <button
                          key={stage}
                          type="button"
                          role="radio"
                          aria-checked={active}
                          onClick={() => setBuilderStage(stage)}
                          className={`rounded-[9px] px-2 py-2 text-[13px] font-medium transition-all cursor-pointer sq-focus ${
                            active
                              ? 'bg-white text-[#111315] shadow-[0_1px_2px_rgba(15,23,42,0.08)]'
                              : 'text-[#6B7280] hover:text-[#111315]'
                          }`}
                        >
                          {BUILDER_STAGE_LABELS[stage]}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* 4. Region / Eligibility */}
                <div>
                  <label
                    htmlFor="builder-region"
                    className="block text-[13px] font-medium text-[#111315]"
                  >
                    4. Region / Eligibility
                  </label>
                  <select
                    id="builder-region"
                    name="region"
                    value={region}
                    onChange={(e) => setRegion(e.target.value)}
                    className="sq-input mt-2 w-full rounded-[11px] border border-[#EAECEF] bg-white px-3.5 py-2.5 text-[14px] text-[#111315]"
                  >
                    {REGIONS.map((item) => (
                      <option key={item} value={item}>
                        {item}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Submit CTA */}
                <div className="pt-2">
                  <SplitButton
                    type="submit"
                    loading={submitting}
                    disabled={Boolean(account?.needsReconnect)}
                    fullWidth
                    testId="setup-submit-cta"
                  >
                    Build my feed
                  </SplitButton>
                </div>
              </form>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
