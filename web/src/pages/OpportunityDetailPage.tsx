import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  Bookmark,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Info,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, Navigate, useParams } from 'react-router-dom';
import {
  APPLICATION_STATUSES,
  DEEP_PREP_CREDIT_COST,
  formatPrepBriefMarkdown,
  type ApplicationStatus,
  type OpportunityDetailDTO,
  type PrepBriefDTO,
} from '../../../shared/types';
import { AppNavbar } from '../components/AppNavbar';
import { CategoryPill, SemanticPill } from '../components/CategoryPill';
import { OrgLogoBadge } from '../components/OrgLogoBadge';
import { SplitButton } from '../components/SplitButton';
import { useToast } from '../components/UndoToast';
import { useSession } from '../context/SessionContext';
import {
  ApiClientError,
  fetchOpportunityDetail,
  generatePrepBrief,
  updateOpportunity,
} from '../lib/api';
import {
  APPLICATION_STATUS_LABELS,
  formatDeadlineSummary,
  formatRelativeTime,
  isSafeExternalHttpsUrl,
} from '../lib/format';

const GEN_STEPS = [
  'Checking past winners & judging criteria...',
  'Mapping your best repos to this program...',
  'Drafting your tailored application brief...',
];

export function OpportunityDetailPage() {
  const { id } = useParams<{ id: string }>();
  const {
    loading: sessionLoading,
    authenticated,
    account,
    usage,
    setUsage,
    markNeedsReconnect,
  } = useSession();
  const { showToast } = useToast();

  const [opportunity, setOpportunity] = useState<OpportunityDetailDTO | null>(null);
  const [prepBrief, setPrepBrief] = useState<PrepBriefDTO | null>(null);
  const [fetching, setFetching] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [notFound, setNotFound] = useState(false);

  const [generating, setGenerating] = useState(false);
  const [genStepIdx, setGenStepIdx] = useState(0);
  const [prepError, setPrepError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [checkedItems, setCheckedItems] = useState<Record<number, boolean>>({});

  const stepIntervalRef = useRef<number | null>(null);

  const loadDetail = useCallback(async () => {
    if (!id) return;
    setFetching(true);
    setErrorMsg(null);
    setNotFound(false);
    try {
      const res = await fetchOpportunityDetail(id);
      setOpportunity(res.opportunity);
      setPrepBrief(res.prepBrief);
      if (res.usage) {
        setUsage(res.usage);
      }
    } catch (err) {
      if (err instanceof ApiClientError) {
        if (err.status === 404) {
          setNotFound(true);
        } else if (err.needsReconnect) {
          markNeedsReconnect();
        }
      }
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load opportunity details.');
    } finally {
      setFetching(false);
    }
  }, [id, setUsage, markNeedsReconnect]);

  useEffect(() => {
    if (!authenticated || !account?.onboarded || !id) return;
    void loadDetail();
  }, [authenticated, account?.onboarded, id, loadDetail]);

  useEffect(() => {
    return () => {
      if (stepIntervalRef.current !== null) {
        window.clearInterval(stepIntervalRef.current);
      }
    };
  }, []);

  if (sessionLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-white">
        <Loader2 className="h-5 w-5 animate-spin text-[#1D85FF]" />
      </div>
    );
  }

  if (!authenticated) {
    return <Navigate to="/" replace />;
  }

  if (!account?.onboarded) {
    return <Navigate to="/setup" replace />;
  }

  const handleToggleSave = async () => {
    if (!opportunity) return;
    const nextSaved = !opportunity.saved;
    setOpportunity({ ...opportunity, saved: nextSaved });
    try {
      const res = await updateOpportunity(opportunity.id, { saved: nextSaved });
      setOpportunity(res.opportunity);
      showToast({ message: nextSaved ? 'Saved to your shortlist' : 'Removed from Saved' });
    } catch {
      void loadDetail();
    }
  };

  const handleMarkApplied = async () => {
    if (!opportunity) return;
    setOpportunity({ ...opportunity, applied: true, applicationStatus: 'drafting' });
    try {
      const res = await updateOpportunity(opportunity.id, {
        applied: true,
        applicationStatus: 'drafting',
      });
      setOpportunity(res.opportunity);
      showToast({ message: 'Marked as Applied (Drafting)' });
    } catch {
      void loadDetail();
    }
  };

  const handleStatusChange = async (nextStatus: ApplicationStatus) => {
    if (!opportunity) return;
    setOpportunity({ ...opportunity, applied: true, applicationStatus: nextStatus });
    try {
      const res = await updateOpportunity(opportunity.id, {
        applied: true,
        applicationStatus: nextStatus,
      });
      setOpportunity(res.opportunity);
      showToast({ message: `Status updated to ${APPLICATION_STATUS_LABELS[nextStatus]}` });
    } catch {
      void loadDetail();
    }
  };

  const handleGenerateBrief = async (regenerate = false) => {
    if (!opportunity || generating) return;
    setPrepError(null);
    setGenerating(true);
    setGenStepIdx(0);

    stepIntervalRef.current = window.setInterval(() => {
      setGenStepIdx((prev) => (prev < GEN_STEPS.length - 1 ? prev + 1 : prev));
    }, 600);

    try {
      const res = await generatePrepBrief(opportunity.id, { regenerate });
      setPrepBrief(res.prepBrief);
      setUsage(res.usage);
      setOpportunity((prev) => (prev ? { ...prev, hasPrepBrief: true } : prev));
      setCheckedItems({});
      showToast({
        message: regenerate ? 'Deep Prep Brief regenerated' : 'Deep Prep Brief ready and saved',
      });
    } catch (err) {
      if (err instanceof ApiClientError && err.needsReconnect) {
        markNeedsReconnect();
      }
      setPrepError(
        err instanceof Error
          ? err.message
          : 'Could not generate your Deep Prep Brief right now. Please try again.'
      );
    } finally {
      if (stepIntervalRef.current !== null) {
        window.clearInterval(stepIntervalRef.current);
        stepIntervalRef.current = null;
      }
      setGenerating(false);
    }
  };

  const handleCopyBrief = async () => {
    if (!prepBrief || !opportunity) return;
    const markdown =
      prepBrief.markdown ||
      formatPrepBriefMarkdown(opportunity.title, opportunity.organization, prepBrief.sections);

    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(markdown);
      } else {
        const ta = document.createElement('textarea');
        ta.value = markdown;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      setCopied(true);
      showToast({ message: 'Brief copied to clipboard' });
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      showToast({ message: 'Could not copy automatically. Select the brief text to copy.' });
    }
  };

  const canRunDeepPrep = usage ? usage.canRunDeepPrep : true;
  const lowForDeepPrep = Boolean(usage && !usage.canRunDeepPrep);
  const deadline = opportunity ? formatDeadlineSummary(opportunity) : null;

  return (
    <div className="min-h-screen bg-white text-[#111315]">
      <AppNavbar />

      <main className="mx-auto max-w-[1080px] px-4 py-7 sm:px-6 sm:py-9">
        <Link
          to="/feed"
          className="inline-flex items-center gap-1.5 text-[13px] font-medium text-[#6B7280] transition-colors hover:text-[#111315] sq-focus rounded-md"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Back to feed</span>
        </Link>

        {fetching ? (
          <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-[3fr_2fr]">
            <div className="h-[420px] animate-pulse rounded-2xl border border-[#EAECEF] bg-[#F7F8FA]" />
            <div className="h-[360px] animate-pulse rounded-2xl border border-[#EAECEF] bg-[#F7F8FA]" />
          </div>
        ) : notFound || !opportunity ? (
          <div className="mt-8 rounded-2xl border border-[#EAECEF] bg-[#F7F8FA] p-10 text-center">
            <h1 className="text-[18px] font-semibold text-[#111315]">
              {notFound ? 'Opportunity not found' : 'Could not load opportunity'}
            </h1>
            <p className="mt-1.5 text-[13.5px] text-[#6B7280]">
              {errorMsg || 'This opportunity may have been removed or is no longer available.'}
            </p>
            <Link
              to="/feed"
              className="mt-5 inline-flex items-center gap-1.5 rounded-[10px] bg-[#141517] px-4 py-2 text-[13px] font-medium text-white"
            >
              Return to your feed
            </Link>
          </div>
        ) : (
          <div className="mt-5 grid grid-cols-1 items-start gap-6 lg:grid-cols-[3fr_2fr]">
            {/* Left Column: Verified Snapshot */}
            <div className="space-y-5">
              {/* Change Detection Banner */}
              {opportunity.hasUpdate && opportunity.changeSummary && (
                <div
                  data-testid="change-detection-banner"
                  className="flex items-start gap-3 rounded-2xl border border-[#CFE3FF] bg-[#EFF6FF] px-4 py-3.5 text-[13.5px] text-[#1D6FE2]"
                >
                  <Info className="mt-0.5 h-4 w-4 shrink-0" />
                  <div>
                    <p className="font-semibold">Program update detected</p>
                    <p className="mt-0.5 text-[#1E40AF]">{opportunity.changeSummary}</p>
                  </div>
                </div>
              )}

              {/* Header Snapshot Card */}
              <section className="rounded-2xl border border-[#EAECEF] bg-white p-6">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <OrgLogoBadge
                      brand={opportunity.brand}
                      organization={opportunity.organization}
                      size="lg"
                    />
                    <div>
                      <p className="text-[13.5px] font-medium text-[#6B7280]">
                        {opportunity.organization}
                      </p>
                      <p className="text-[12px] text-[#9499A3]">{opportunity.domain}</p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <CategoryPill category={opportunity.category} />
                    <SemanticPill tone="verified" className="tabular-nums">
                      <ShieldCheck className="h-3 w-3" />
                      <span>Verified open · Checked {formatRelativeTime(opportunity.verifiedAt)}</span>
                    </SemanticPill>
                  </div>
                </div>

                <h1 className="mt-4 text-2xl font-semibold leading-[1.2] tracking-[-0.025em] text-[#111315] sm:text-[28px]">
                  {opportunity.title}
                </h1>

                {/* Value & Deadline Metrics Strip */}
                <div className="mt-5 grid grid-cols-1 gap-3 rounded-xl bg-[#F7F8FA] p-4 sm:grid-cols-2">
                  <div>
                    <p className="text-[11.5px] font-medium uppercase tracking-[0.04em] text-[#6B7280]">
                      Funding / Prize
                    </p>
                    <p className="mt-1 text-[18px] font-semibold text-[#111315] tabular-nums">
                      {opportunity.valueDisplay}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11.5px] font-medium uppercase tracking-[0.04em] text-[#6B7280]">
                      Verified Deadline
                    </p>
                    <div className="mt-1.5 flex items-center gap-2">
                      {deadline && (
                        <SemanticPill tone={deadline.tone} className="tabular-nums">
                          {deadline.text}
                        </SemanticPill>
                      )}
                      {opportunity.deadlineIso && !opportunity.isRolling && (
                        <span className="text-[12px] text-[#6B7280] tabular-nums">
                          {opportunity.deadlineIso}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Action Row */}
                <div className="mt-5 flex flex-wrap items-center gap-2.5">
                  {isSafeExternalHttpsUrl(opportunity.officialUrl) && (
                    <a
                      href={opportunity.officialUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-2 rounded-[10px] bg-[#141517] px-4 py-2.5 text-[13.5px] font-medium text-white transition-colors hover:bg-[#23262B] sq-focus"
                    >
                      <span>Apply on official site</span>
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  )}

                  <button
                    type="button"
                    onClick={() => void handleToggleSave()}
                    aria-pressed={opportunity.saved}
                    className={`inline-flex items-center gap-1.5 rounded-[10px] border px-3.5 py-2.5 text-[13.5px] font-medium transition-colors cursor-pointer sq-focus ${
                      opportunity.saved
                        ? 'border-[#1D85FF]/30 bg-[#EFF6FF] text-[#1D6FE2]'
                        : 'border-[#EAECEF] bg-white text-[#374151] hover:border-[#D5D9E0] hover:text-[#111315]'
                    }`}
                  >
                    <Bookmark className={`h-3.5 w-3.5 ${opportunity.saved ? 'fill-current' : ''}`} />
                    <span>{opportunity.saved ? 'Saved' : 'Save'}</span>
                  </button>

                  {!opportunity.applied ? (
                    <button
                      type="button"
                      onClick={() => void handleMarkApplied()}
                      data-testid="mark-applied-btn"
                      className="inline-flex items-center gap-1.5 rounded-[10px] border border-[#EAECEF] bg-white px-3.5 py-2.5 text-[13.5px] font-medium text-[#374151] transition-colors hover:border-[#D5D9E0] hover:text-[#111315] cursor-pointer sq-focus"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5 text-[#15803D]" />
                      <span>Mark as Applied</span>
                    </button>
                  ) : (
                    <div className="inline-flex items-center gap-2 rounded-[10px] border border-[#BBF7D0] bg-[#ECFDF3] px-3 py-1.5">
                      <span className="text-[12px] font-medium text-[#15803D]">Applied</span>
                      <label htmlFor="detail-app-status" className="sr-only">
                        Application status
                      </label>
                      <select
                        id="detail-app-status"
                        data-testid="detail-status-select"
                        value={opportunity.applicationStatus}
                        onChange={(e) =>
                          void handleStatusChange(e.target.value as ApplicationStatus)
                        }
                        className="rounded-[7px] border border-[#BBF7D0] bg-white px-2.5 py-1 text-[12.5px] font-medium text-[#111315] cursor-pointer sq-focus"
                      >
                        {APPLICATION_STATUSES.map((st) => (
                          <option key={st} value={st}>
                            {APPLICATION_STATUS_LABELS[st]}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>
              </section>

              {/* Eligibility Checklist */}
              <section className="rounded-2xl border border-[#EAECEF] bg-white p-6">
                <h2 className="text-[16px] font-semibold tracking-[-0.015em] text-[#111315]">
                  Eligibility checklist
                </h2>
                <p className="mt-1 text-[13px] text-[#6B7280]">{opportunity.whyItFits}</p>

                <ul className="mt-4 space-y-2.5">
                  {opportunity.eligibilityChecks.map((check) => {
                    const isMet = check.status === 'met';
                    return (
                      <li
                        key={check.label}
                        className="flex items-start gap-3 rounded-xl border border-[#EAECEF] bg-[#F7F8FA]/70 px-3.5 py-3"
                      >
                        <span
                          className={`mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold ${
                            isMet
                              ? 'bg-[#ECFDF3] text-[#15803D]'
                              : 'bg-[#FEF9E7] text-[#B7791F]'
                          }`}
                          aria-label={isMet ? 'Met' : 'Check'}
                        >
                          {isMet ? <Check className="h-3 w-3" /> : '!'}
                        </span>
                        <div className="min-w-0">
                          <p className="text-[13.5px] font-medium text-[#111315]">{check.label}</p>
                          <p className="mt-0.5 text-[12.5px] text-[#6B7280]">{check.detail}</p>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </section>

              {/* Summary & Key Requirements */}
              <section className="rounded-2xl border border-[#EAECEF] bg-white p-6">
                <h2 className="text-[16px] font-semibold tracking-[-0.015em] text-[#111315]">
                  Summary &amp; key requirements
                </h2>
                <ul className="mt-3.5 space-y-2.5 text-[14px] leading-[1.6] text-[#374151]">
                  {opportunity.summaryBullets.map((bullet) => (
                    <li key={bullet} className="flex items-start gap-2.5">
                      <span
                        className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[#1D85FF]"
                        aria-hidden="true"
                      />
                      <span>{bullet}</span>
                    </li>
                  ))}
                </ul>
              </section>
            </div>

            {/* Right Column: 1-Click Deep Prep Brief */}
            <aside className="lg:sticky lg:top-[84px]">
              <section
                data-testid="prep-brief-panel"
                className="rounded-2xl border border-[#EAECEF] bg-[#F7F8FA] p-6"
              >
                {generating ? (
                  /* Generating 3-step live progress state */
                  <div data-testid="prep-generating" className="space-y-4">
                    <div className="flex items-center gap-2 text-[15px] font-semibold text-[#111315]">
                      <Loader2 className="h-4 w-4 animate-spin text-[#1D85FF]" />
                      <span>Preparing your Deep Prep Brief</span>
                    </div>
                    <p className="text-[13px] text-[#6B7280]">
                      Pulling official program signals and mapping your profile projects.
                    </p>
                    <ol className="space-y-2.5 pt-1">
                      {GEN_STEPS.map((label, idx) => {
                        const isDone = idx < genStepIdx;
                        const isActive = idx === genStepIdx;
                        return (
                          <li
                            key={label}
                            className={`flex items-center gap-2.5 rounded-xl border px-3.5 py-2.5 text-[13px] ${
                              isActive
                                ? 'border-[#BFDBFE] bg-white text-[#111315] font-medium'
                                : isDone
                                  ? 'border-[#EAECEF] bg-white text-[#15803D]'
                                  : 'border-[#EAECEF] bg-white/50 text-[#6B7280]'
                            }`}
                          >
                            {isDone ? (
                              <Check className="h-3.5 w-3.5 shrink-0 text-[#15803D]" />
                            ) : isActive ? (
                              <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-[#1D85FF]" />
                            ) : (
                              <span className="h-3.5 w-3.5 shrink-0 rounded-full border border-[#D5D9E0]" />
                            )}
                            <span>{label}</span>
                          </li>
                        );
                      })}
                    </ol>
                  </div>
                ) : !prepBrief ? (
                  /* Before Generating State */
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <h2 className="text-[18px] font-semibold tracking-[-0.02em] text-[#111315]">
                        Deep Prep Brief
                      </h2>
                      <SemanticPill tone="info" className="tabular-nums">
                        <Sparkles className="h-3 w-3" />
                        <span>~{DEEP_PREP_CREDIT_COST} credits</span>
                      </SemanticPill>
                    </div>

                    <p className="mt-2.5 text-[13.5px] leading-[1.6] text-[#6B7280]">
                      Let Sidequest research past winners, judging criteria, and draft a tailored
                      pitch angle using your GitHub projects.
                    </p>

                    <div className="mt-4 rounded-xl border border-[#EAECEF] bg-white p-3.5 text-[12.5px] text-[#374151] tabular-nums">
                      <p className="font-medium text-[#111315]">
                        Uses ~{DEEP_PREP_CREDIT_COST} Context.dev credits (deep research)
                      </p>
                      {usage && (
                        <p className="mt-0.5 text-[#6B7280]">
                          {usage.creditsRemaining.toLocaleString('en-US')} credits remaining · Saved
                          permanently once generated
                        </p>
                      )}
                    </div>

                    <ul className="mt-4 space-y-2 text-[13px] text-[#374151]">
                      {[
                        'What they actually pick & reviewer signals',
                        'Your strongest angle & repo to lead with',
                        'Tailored pitch & application answer outline',
                        'Submission checklist & watchouts',
                      ].map((item) => (
                        <li key={item} className="flex items-center gap-2">
                          <Check className="h-3.5 w-3.5 shrink-0 text-[#1D85FF]" />
                          <span>{item}</span>
                        </li>
                      ))}
                    </ul>

                    {prepError && (
                      <div
                        role="alert"
                        className="mt-4 flex items-start gap-2 rounded-xl border border-[#FECACA] bg-[#FEF2F2] p-3 text-[12.5px] text-[#B91C1C]"
                      >
                        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                        <span>{prepError}</span>
                      </div>
                    )}

                    {lowForDeepPrep && usage ? (
                      <div
                        data-testid="low-credit-guard"
                        className="mt-5 rounded-xl border border-[#F3DC9B] bg-[#FEF9E7] p-4"
                      >
                        <div className="flex items-start gap-2.5 text-[13px] text-[#8A5A10]">
                          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#B7791F]" />
                          <div>
                            <p className="font-semibold text-[#B7791F]">
                              Not enough credits for deep research
                            </p>
                            <p className="mt-1 tabular-nums">
                              Deep Prep Brief requires at least {DEEP_PREP_CREDIT_COST} credits (you
                              have {usage.creditsRemaining.toLocaleString('en-US')} left).
                            </p>
                            <a
                              href={usage.upgradeUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="mt-2.5 inline-flex items-center gap-1 font-medium text-[#111315] underline underline-offset-4 hover:text-[#1D85FF]"
                            >
                              <span>Need more credits? Upgrade your workspace on Context.dev</span>
                              <ExternalLink className="h-3 w-3" />
                            </a>
                          </div>
                        </div>
                      </div>
                    ) : null}

                    <div className="mt-5">
                      <SplitButton
                        onClick={() => void handleGenerateBrief(false)}
                        disabled={!canRunDeepPrep || Boolean(account?.needsReconnect)}
                        fullWidth
                        testId="generate-prep-btn"
                      >
                        Generate Deep Prep Brief
                      </SplitButton>
                    </div>
                  </div>
                ) : (
                  /* Persisted Generated Brief View */
                  <div data-testid="prep-brief-content" className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="text-[11.5px] font-medium uppercase tracking-[0.04em] text-[#1D85FF]">
                          Generated for your profile
                        </p>
                        <h2 className="mt-0.5 text-[17px] font-semibold tracking-[-0.015em] text-[#111315]">
                          Deep Prep Brief
                        </h2>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => void handleCopyBrief()}
                          data-testid="copy-brief-btn"
                          className="inline-flex items-center gap-1.5 rounded-[9px] border border-[#EAECEF] bg-white px-3 py-1.5 text-[12.5px] font-medium text-[#111315] transition-colors hover:border-[#D5D9E0] cursor-pointer sq-focus"
                        >
                          {copied ? (
                            <>
                              <Check className="h-3.5 w-3.5 text-[#15803D]" />
                              <span>Copied</span>
                            </>
                          ) : (
                            <>
                              <Copy className="h-3.5 w-3.5 text-[#6B7280]" />
                              <span>Copy full brief</span>
                            </>
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleGenerateBrief(true)}
                          disabled={!canRunDeepPrep || Boolean(account?.needsReconnect)}
                          title={
                            canRunDeepPrep
                              ? `Regenerate brief (~${DEEP_PREP_CREDIT_COST} credits)`
                              : `Requires at least ${DEEP_PREP_CREDIT_COST} credits`
                          }
                          className="inline-flex items-center gap-1 rounded-[9px] border border-[#EAECEF] bg-white px-2.5 py-1.5 text-[12px] font-medium text-[#6B7280] transition-colors hover:border-[#D5D9E0] hover:text-[#111315] disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer sq-focus"
                        >
                          <RefreshCw className="h-3 w-3" />
                          <span>Regenerate</span>
                        </button>
                      </div>
                    </div>

                    {prepError && (
                      <div
                        role="alert"
                        className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] p-3 text-[12.5px] text-[#B91C1C]"
                      >
                        {prepError}
                      </div>
                    )}

                    {/* Section 1: What they actually pick */}
                    <div className="rounded-xl border border-[#EAECEF] bg-white p-4">
                      <h3 className="text-[13.5px] font-semibold text-[#111315]">
                        1. What they actually pick
                      </h3>
                      <p className="mt-1.5 text-[13px] leading-[1.55] text-[#374151]">
                        {prepBrief.sections.fitAnalysis.verdict}
                      </p>
                      <ul className="mt-2.5 space-y-1.5 text-[12.5px] text-[#374151]">
                        {prepBrief.sections.fitAnalysis.strengths.map((s) => (
                          <li key={s} className="flex items-start gap-2">
                            <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#15803D]" />
                            <span>{s}</span>
                          </li>
                        ))}
                      </ul>
                      {prepBrief.sections.fitAnalysis.gapsToAddress.length > 0 && (
                        <div className="mt-3 rounded-lg bg-[#FEF9E7] px-3 py-2 text-[12px] text-[#8A5A10]">
                          <p className="font-medium text-[#B7791F]">Watchouts to address</p>
                          <ul className="mt-1 space-y-1">
                            {prepBrief.sections.fitAnalysis.gapsToAddress.map((gap) => (
                              <li key={gap}>• {gap}</li>
                            ))}
                          </ul>
                        </div>
                      )}
                      {isSafeExternalHttpsUrl(opportunity.officialUrl) && (
                        <a
                          href={opportunity.officialUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="mt-3 inline-flex items-center gap-1 text-[12px] font-medium text-[#1D6FE2] hover:underline"
                        >
                          <span>Source: {opportunity.domain}</span>
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      )}
                    </div>

                    {/* Section 2: Your strongest angle */}
                    <div className="rounded-xl border border-[#EAECEF] bg-white p-4">
                      <h3 className="text-[13.5px] font-semibold text-[#111315]">
                        2. Your strongest angle
                      </h3>
                      <p className="mt-1.5 text-[13px] font-medium leading-[1.5] text-[#111315]">
                        {prepBrief.sections.positioningStrategy.angle}
                      </p>
                      <p className="mt-1.5 text-[12.5px] leading-[1.55] text-[#6B7280]">
                        {prepBrief.sections.positioningStrategy.differentiator}
                      </p>
                      <ul className="mt-2.5 space-y-1.5 text-[12.5px] text-[#374151]">
                        {prepBrief.sections.positioningStrategy.proofPoints.map((pt) => (
                          <li key={pt} className="flex items-start gap-2">
                            <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#1D85FF]" />
                            <span>{pt}</span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    {/* Section 3: Tailored pitch & answer outline */}
                    <div className="rounded-xl border border-[#EAECEF] bg-white p-4">
                      <h3 className="text-[13.5px] font-semibold text-[#111315]">
                        3. Tailored pitch &amp; answer outline
                      </h3>
                      <div className="mt-2.5 space-y-3">
                        {prepBrief.sections.applicationOutline.map((item) => (
                          <div
                            key={item.section}
                            className="rounded-lg border border-[#EAECEF] bg-[#F7F8FA] p-3"
                          >
                            <p className="text-[12.5px] font-semibold text-[#111315]">
                              {item.section}
                            </p>
                            <p className="mt-1 text-[12px] text-[#6B7280]">{item.guidance}</p>
                            <p className="mt-2 rounded-md border border-[#EAECEF] bg-white px-2.5 py-2 text-[12.5px] leading-[1.5] text-[#111315]">
                              {item.draftStarter}
                            </p>
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Section 4: Checklist & watchouts */}
                    <div className="rounded-xl border border-[#EAECEF] bg-white p-4">
                      <h3 className="text-[13.5px] font-semibold text-[#111315]">
                        4. Checklist &amp; watchouts
                      </h3>
                      <ul className="mt-2.5 space-y-2">
                        {prepBrief.sections.submissionChecklist.map((entry, idx) => {
                          const isChecked = Boolean(checkedItems[idx]);
                          return (
                            <li key={entry.item}>
                              <label className="flex cursor-pointer items-start gap-2.5 text-[12.5px] text-[#374151]">
                                <input
                                  type="checkbox"
                                  checked={isChecked}
                                  onChange={() =>
                                    setCheckedItems((prev) => ({ ...prev, [idx]: !prev[idx] }))
                                  }
                                  className="mt-0.5 h-4 w-4 rounded border-[#D5D9E0] accent-[#1D85FF]"
                                />
                                <span className={isChecked ? 'line-through text-[#9499A3]' : ''}>
                                  {entry.item}
                                  {entry.required && (
                                    <span className="ml-1.5 rounded-full bg-[#F3F4F6] px-1.5 py-0.5 text-[10.5px] font-medium text-[#374151] no-underline">
                                      Required
                                    </span>
                                  )}
                                </span>
                              </label>
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  </div>
                )}
              </section>
            </aside>
          </div>
        )}
      </main>
    </div>
  );
}
