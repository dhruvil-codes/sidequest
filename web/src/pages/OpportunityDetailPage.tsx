import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, Navigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Bookmark,
  CheckCircle,
  Checkmark,
  Copy,
  Flash,
  Icon,
  Launch,
  MagicWand,
  Notification,
  Renew,
  Warning,
} from '@/components/quartz/icon';
import {
  Alert,
  AlertDescription,
  AlertTitle,
} from '@/components/quartz/ui/alert';
import { Badge } from '@/components/quartz/ui/badge';
import { Button } from '@/components/quartz/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/quartz/ui/card';
import { Checkbox } from '@/components/quartz/ui/checkbox';
import {
  DataList,
  DataListItem,
  DataListLabel,
  DataListValue,
} from '@/components/quartz/ui/data-list';
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from '@/components/quartz/ui/empty-state';
import {
  Panel,
  PanelAction,
  PanelBody,
  PanelFooter,
  PanelHeader,
  PanelMeta,
  PanelTitle,
} from '@/components/quartz/ui/panel';
import { NativeSelect, NativeSelectOption } from '@/components/quartz/ui/select';
import { Skeleton } from '@/components/quartz/ui/skeleton';
import { Status } from '@/components/quartz/ui/status';
import { toast } from '@/components/quartz/ui/toast';
import {
  APPLICATION_STATUSES,
  FAST_PREP_CREDIT_COST,
  formatPrepBriefMarkdown,
  ULTRA_PREP_CREDIT_COST,
  type ApplicationStatus,
  type OpportunityDetailDTO,
  type PrepBriefDTO,
  type PrepBriefMode,
} from '../../../shared/types';
import { AppNavbar } from '../components/AppNavbar';
import { OrgLogoBadge } from '../components/OrgLogoBadge';
import { UpgradeContextCard } from '../components/UpgradeContextCard';
import { useSession } from '../context/SessionContext';
import {
  ApiClientError,
  fetchOpportunityDetail,
  prepOpportunity,
  updateOpportunity,
  watchOpportunity,
} from '../lib/api';
import { CATEGORY_KIND } from '../lib/categoryKind';
import {
  APPLICATION_STATUS_LABELS,
  CATEGORY_LABELS,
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

  const [opportunity, setOpportunity] = useState<OpportunityDetailDTO | null>(null);
  const [prepBrief, setPrepBrief] = useState<PrepBriefDTO | null>(null);
  const [fetching, setFetching] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [notFound, setNotFound] = useState(false);

  const [generating, setGenerating] = useState(false);
  const [genStepIdx, setGenStepIdx] = useState(0);
  const [prepError, setPrepError] = useState<string | null>(null);
  const [watching, setWatching] = useState(false);
  const [isWatched, setIsWatched] = useState(false);
  const [upgradeReason, setUpgradeReason] = useState<'usage_exceeded' | 'monitor_limit' | null>(null);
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
      <div className="flex min-h-dvh items-center justify-center">
        <Status status="running">Loading opportunity</Status>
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
      toast(nextSaved ? 'Saved to your shortlist' : 'Removed from Saved');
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
      toast.success('Marked as Applied (Drafting)');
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
      toast.success(`Status updated to ${APPLICATION_STATUS_LABELS[nextStatus]}`);
    } catch {
      void loadDetail();
    }
  };

  const handleWatchPortal = async () => {
    if (!opportunity || watching) return;
    setWatching(true);
    setUpgradeReason(null);
    try {
      const res = await watchOpportunity(opportunity.id, { schedule: 'weekly' });
      setIsWatched(true);
      toast.success(
        res.alreadyWatching
          ? `Already watching ${opportunity.title}`
          : `Watching ${opportunity.title} weekly (1 cr/run)`
      );
    } catch (err) {
      if (
        err instanceof ApiClientError &&
        (err.status === 409 || err.code === 'MONITOR_LIMIT_REACHED')
      ) {
        setUpgradeReason('monitor_limit');
      } else {
        toast.fail(err instanceof ApiClientError ? err.message : 'Could not watch this portal.');
      }
    } finally {
      setWatching(false);
    }
  };

  const handleGenerateBrief = async (mode: PrepBriefMode = 'fast', regenerate = false) => {
    if (!opportunity || generating) return;
    setPrepError(null);
    setUpgradeReason(null);
    setGenerating(true);
    setGenStepIdx(0);

    stepIntervalRef.current = window.setInterval(() => {
      setGenStepIdx((prev) => (prev < GEN_STEPS.length - 1 ? prev + 1 : prev));
    }, 600);

    try {
      const res = await prepOpportunity(opportunity.id, { mode, regenerate });
      setPrepBrief(res.prepBrief);
      setUsage(res.usage);
      setOpportunity((prev) => (prev ? { ...prev, hasPrepBrief: true } : prev));
      setCheckedItems({});
      const label = mode === 'ultra' ? 'Ultra Deep Research Brief' : 'Fast Prep Brief';
      toast.success(regenerate ? `${label} updated` : `${label} ready and saved`);
    } catch (err) {
      if (err instanceof ApiClientError) {
        if (err.needsReconnect) markNeedsReconnect();
        if (err.status === 402 || err.code === 'USAGE_EXCEEDED') {
          setUpgradeReason('usage_exceeded');
          return;
        }
      }
      setPrepError(
        err instanceof Error
          ? err.message
          : 'Could not generate your Prep Brief right now. Please try again.'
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
      toast.success('Brief copied to clipboard');
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.warn('Could not copy automatically. Select the brief text to copy.');
    }
  };

  const canRunFastPrep = usage ? usage.canRunFastPrep : true;
  const canRunDeepPrep = usage ? usage.canRunDeepPrep : true;
  const lowForFastPrep = Boolean(usage && !usage.canRunFastPrep);
  const deadline = opportunity ? formatDeadlineSummary(opportunity) : null;

  return (
    <div className="min-h-dvh text-text-1">
      <AppNavbar />

      <main className="mx-auto max-w-(--container) px-(--gutter-sm) py-7 sm:px-(--gutter) sm:py-9">
        <Button
          variant="ghost"
          size="sm"
          nativeButton={false}
          role="link"
          render={<Link to="/feed" />}
        >
          <Icon icon={ArrowLeft} size={16} />
          <span>Back to feed</span>
        </Button>

        {fetching ? (
          <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-[3fr_2fr]">
            <Skeleton className="h-96 w-full" />
            <Skeleton className="h-80 w-full" />
          </div>
        ) : notFound || !opportunity ? (
          <div className="mt-8">
            <Empty>
              <EmptyHeader>
                <EmptyTitle>
                  {notFound ? 'Opportunity not found' : 'Could not load opportunity'}
                </EmptyTitle>
                <EmptyDescription>
                  {errorMsg || 'This opportunity may have been removed or is no longer available.'}
                </EmptyDescription>
              </EmptyHeader>
              <EmptyContent>
                <Button
                  variant="secondary"
                  size="sm"
                  nativeButton={false}
          role="link"
                  render={<Link to="/feed" />}
                >
                  Return to your feed
                </Button>
              </EmptyContent>
            </Empty>
          </div>
        ) : (
          <div className="mt-5 grid grid-cols-1 items-start gap-6 lg:grid-cols-[3fr_2fr]">
            {/* Left Column: Verified Snapshot */}
            <div className="space-y-5">
              {opportunity.hasUpdate && opportunity.changeSummary && (
                <Alert data-testid="change-detection-banner">
                  <AlertTitle>Program update detected</AlertTitle>
                  <AlertDescription>{opportunity.changeSummary}</AlertDescription>
                </Alert>
              )}

              {/* Header Snapshot Card */}
              <Card size="lg">
                <CardContent className="gap-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <OrgLogoBadge
                        brand={opportunity.brand}
                        organization={opportunity.organization}
                        size="lg"
                      />
                      <div>
                        <p className="type-label text-text-2">{opportunity.organization}</p>
                        <code className="type-code-sm text-text-3">{opportunity.domain}</code>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5">
                      <Badge
                        kind={CATEGORY_KIND[opportunity.category]}
                        label={CATEGORY_LABELS[opportunity.category]}
                      />
                      <Status status="ok">Verified open</Status>
                      <span className="type-body-sm text-text-3 data">
                        Checked {formatRelativeTime(opportunity.verifiedAt)}
                      </span>
                    </div>
                  </div>

                  <h1 className="type-heading-lg text-text-1">{opportunity.title}</h1>

                  {/* Value & Verified Deadline DataList */}
                  <div className="border-y border-hair py-4">
                    <DataList orientation="horizontal">
                      <DataListItem>
                        <DataListLabel>Funding / prize</DataListLabel>
                        <DataListValue numeric className="type-heading-sm text-text-1">
                          {opportunity.valueDisplay}
                        </DataListValue>
                      </DataListItem>
                      <DataListItem>
                        <DataListLabel>Verified deadline</DataListLabel>
                        <DataListValue className="flex flex-wrap items-center gap-2">
                          {deadline && (
                            <Badge status={deadline.tone === 'amber' ? 'warn' : undefined}>
                              <span className="data">{deadline.text}</span>
                            </Badge>
                          )}
                          {opportunity.deadlineIso && !opportunity.isRolling && (
                            <span className="type-body-sm text-text-3 data">
                              {opportunity.deadlineIso}
                            </span>
                          )}
                        </DataListValue>
                      </DataListItem>
                    </DataList>
                  </div>

                  {/* Action Row */}
                  <div className="flex flex-wrap items-center gap-2">
                    {isSafeExternalHttpsUrl(opportunity.officialUrl) && (
                      <Button
                        variant="secondary"
                        nativeButton={false}
          role="link"
                        render={
                          <a
                            href={opportunity.officialUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                          />
                        }
                      >
                        <span>Apply on official site</span>
                        <Icon icon={Launch} size={16} />
                      </Button>
                    )}

                    <Button
                      variant="secondary"
                      pressed={opportunity.saved}
                      onClick={() => void handleToggleSave()}
                    >
                      <Icon icon={Bookmark} size={16} />
                      <span>{opportunity.saved ? 'Saved' : 'Save'}</span>
                    </Button>

                    <Button
                      variant="secondary"
                      pressed={isWatched}
                      pending={watching}
                      pendingLabel="Watching..."
                      onClick={() => void handleWatchPortal()}
                      data-testid="detail-watch-portal-btn"
                    >
                      <Icon icon={Notification} size={16} />
                      <span>{isWatched ? 'Watching' : 'Watch portal'}</span>
                    </Button>

                    {!opportunity.applied ? (
                      <Button
                        variant="secondary"
                        onClick={() => void handleMarkApplied()}
                        data-testid="mark-applied-btn"
                      >
                        <Icon icon={CheckCircle} size={16} />
                        <span>Mark as Applied</span>
                      </Button>
                    ) : (
                      <div className="inline-flex items-center gap-2">
                        <Status status="ok">Applied</Status>
                        <NativeSelect
                          id="detail-app-status"
                          data-testid="detail-status-select"
                          size="sm"
                          aria-label="Application status"
                          value={opportunity.applicationStatus}
                          onChange={(e) =>
                            void handleStatusChange(e.target.value as ApplicationStatus)
                          }
                        >
                          {APPLICATION_STATUSES.map((st) => (
                            <NativeSelectOption key={st} value={st}>
                              {APPLICATION_STATUS_LABELS[st]}
                            </NativeSelectOption>
                          ))}
                        </NativeSelect>
                      </div>
                    )}
                  </div>
                </CardContent>
              </Card>

              {/* Eligibility Checklist Card */}
              <Card>
                <CardHeader>
                  <CardTitle>
                    <h2 className="type-heading-xs text-text-1">Eligibility checklist</h2>
                  </CardTitle>
                  <CardDescription>{opportunity.whyItFits}</CardDescription>
                </CardHeader>
                <CardContent className="gap-0 p-0">
                  <ul>
                    {opportunity.eligibilityChecks.map((check) => {
                      const isMet = check.status === 'met';
                      return (
                        <li
                          key={check.label}
                          className="rule-row flex items-start gap-3 px-4 py-3"
                        >
                          <span
                            aria-label={isMet ? 'Met' : 'Check'}
                            data-status={isMet ? undefined : 'warn'}
                            className="mt-0.5 shrink-0"
                          >
                            {isMet ? (
                              <Icon icon={Checkmark} size={16} className="text-text-1" />
                            ) : (
                              <Icon icon={Warning} size={16} className="text-warn-text" />
                            )}
                          </span>
                          <div className="min-w-0">
                            <p className="type-label text-text-1">{check.label}</p>
                            <p className="mt-0.5 type-body-sm text-text-2">{check.detail}</p>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                </CardContent>
              </Card>

              {/* Summary & Key Requirements Card */}
              <Card>
                <CardHeader>
                  <CardTitle>
                    <h2 className="type-heading-xs text-text-1">Summary &amp; key requirements</h2>
                  </CardTitle>
                </CardHeader>
                <CardContent className="gap-0 p-0">
                  <ul>
                    {opportunity.summaryBullets.map((bullet) => (
                      <li
                        key={bullet}
                        className="rule-row px-4 py-3 type-body text-text-2"
                      >
                        {bullet}
                      </li>
                    ))}
                  </ul>
                </CardContent>
              </Card>
            </div>

            {/* Right Column: 1-Click Deep Prep Brief Panel */}
            <aside className="lg:sticky lg:top-20">
              <Panel data-testid="prep-brief-panel" data-kind="run">
                {generating ? (
                  <>
                    <PanelHeader>
                      <PanelTitle>Preparing your Deep Prep Brief</PanelTitle>
                      <PanelAction>
                        <Status status="running">Running</Status>
                      </PanelAction>
                    </PanelHeader>
                    <PanelBody data-testid="prep-generating" data-motion="reveal">
                      <p className="rule-row px-4 py-3 type-body-sm text-text-2">
                        Pulling official program signals and mapping your profile projects.
                      </p>
                      <ol>
                        {GEN_STEPS.map((label, idx) => {
                          const isDone = idx < genStepIdx;
                          const isActive = idx === genStepIdx;
                          return (
                            <li
                              key={label}
                              className="rule-row flex items-center justify-between gap-3 px-4 py-3"
                            >
                              <span
                                className={
                                  isActive || isDone
                                    ? 'type-label text-text-1'
                                    : 'type-body-sm text-text-2'
                                }
                              >
                                {label}
                              </span>
                              <Status
                                status={isDone ? 'ok' : isActive ? 'running' : 'queued'}
                              />
                            </li>
                          );
                        })}
                      </ol>
                    </PanelBody>
                  </>
                ) : !prepBrief ? (
                  <>
                    <PanelHeader>
                      <PanelTitle>
                        <h2 className="type-label text-text-1">Fast Prep Brief</h2>
                      </PanelTitle>
                      <PanelMeta>{FAST_PREP_CREDIT_COST} credits</PanelMeta>
                    </PanelHeader>

                    <PanelBody className="gap-4 p-4">
                      <p className="type-body-sm text-text-2">
                        Generate an instant Fast Prep Brief ({FAST_PREP_CREDIT_COST} cr) or run
                        Ultra Deep Research ({ULTRA_PREP_CREDIT_COST} cr) for full rubric and past
                        winner analysis.
                      </p>

                      <div className="space-y-1 border-y border-hair py-3 type-body-sm data">
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 type-label text-text-1">
                          <span>Fast Prep: {FAST_PREP_CREDIT_COST} cr</span>
                          <span>Ultra Deep Research: {ULTRA_PREP_CREDIT_COST} cr</span>
                        </div>
                        {usage && (
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-text-2">
                            <span>
                              {usage.creditsRemaining.toLocaleString('en-US')} credits remaining
                            </span>
                            <span>Saved permanently once generated</span>
                          </div>
                        )}
                      </div>

                      <ul className="space-y-2 type-body-sm text-text-2">
                        {[
                          'What they actually pick & reviewer signals',
                          'Your strongest angle & repo to lead with',
                          'Tailored pitch & application answer outline',
                          'Submission checklist & watchouts',
                        ].map((item) => (
                          <li key={item} className="flex items-center gap-2">
                            <Icon icon={Checkmark} size={12} className="text-text-1" />
                            <span>{item}</span>
                          </li>
                        ))}
                      </ul>

                      {prepError && (
                        <Alert status="fail" size="sm">
                          <AlertDescription>{prepError}</AlertDescription>
                        </Alert>
                      )}

                      {(lowForFastPrep || upgradeReason) && (
                        <UpgradeContextCard
                          reason={upgradeReason ?? 'usage_exceeded'}
                          usage={usage}
                          requiredCredits={
                            upgradeReason === 'monitor_limit' ? undefined : FAST_PREP_CREDIT_COST
                          }
                        />
                      )}
                    </PanelBody>

                    <PanelFooter className="flex-col gap-2">
                      <Button
                        variant="primary"
                        size="lg"
                        arrow
                        disabled={!canRunFastPrep || Boolean(account?.needsReconnect)}
                        onClick={() => void handleGenerateBrief('fast', false)}
                        data-testid="generate-prep-btn"
                        className="w-full"
                      >
                        <Icon icon={Flash} size={16} />
                        <span>Generate Fast Prep Brief ({FAST_PREP_CREDIT_COST} cr)</span>
                      </Button>
                      <Button
                        variant="secondary"
                        size="sm"
                        disabled={!canRunDeepPrep || Boolean(account?.needsReconnect)}
                        onClick={() => void handleGenerateBrief('ultra', false)}
                        data-testid="generate-ultra-prep-btn"
                        className="w-full"
                      >
                        <Icon icon={MagicWand} size={12} />
                        <span>Ultra Deep Research ({ULTRA_PREP_CREDIT_COST} cr)</span>
                      </Button>
                    </PanelFooter>
                  </>
                ) : (
                  <>
                    <PanelHeader className="h-auto flex-wrap gap-y-2 py-2.5">
                      <PanelTitle>
                        <h2 className="type-label text-text-1">
                          {prepBrief.mode === 'ultra'
                            ? 'Ultra Deep Research Brief'
                            : 'Fast Prep Brief'}
                        </h2>
                      </PanelTitle>
                      <PanelAction>
                        <Button
                          variant="secondary"
                          size="xs"
                          onClick={() => void handleCopyBrief()}
                          data-testid="copy-brief-btn"
                        >
                          <Icon icon={copied ? Checkmark : Copy} size={16} />
                          <span>{copied ? 'Copied' : 'Copy full brief'}</span>
                        </Button>
                        {prepBrief.mode === 'fast' && (
                          <Button
                            variant="secondary"
                            size="xs"
                            disabled={!canRunDeepPrep || Boolean(account?.needsReconnect)}
                            onClick={() => void handleGenerateBrief('ultra', true)}
                            data-testid={`upgrade-prep-ultra-${opportunity.id}`}
                          >
                            <Icon icon={MagicWand} size={12} />
                            <span>Upgrade to Ultra ({ULTRA_PREP_CREDIT_COST} cr)</span>
                          </Button>
                        )}
                        <Button
                          variant="ghost"
                          size="xs"
                          disabled={!canRunFastPrep || Boolean(account?.needsReconnect)}
                          onClick={() => void handleGenerateBrief(prepBrief.mode, true)}
                        >
                          <Icon icon={Renew} size={16} />
                          <span>Regenerate</span>
                        </Button>
                      </PanelAction>
                    </PanelHeader>

                    <PanelBody data-testid="prep-brief-content" data-motion="reveal">
                      {prepError && (
                        <div className="rule-row p-4">
                          <Alert status="fail" size="sm">
                            <AlertDescription>{prepError}</AlertDescription>
                          </Alert>
                        </div>
                      )}

                      {/* Section 1: What they actually pick */}
                      <div className="rule-row space-y-3 p-4">
                        <h3 className="type-label text-text-1">1. What they actually pick</h3>
                        <p className="type-body-sm text-text-2">
                          {prepBrief.sections.fitAnalysis.verdict}
                        </p>
                        <ul className="space-y-1.5 type-body-sm text-text-2">
                          {prepBrief.sections.fitAnalysis.strengths.map((s) => (
                            <li key={s} className="flex items-start gap-2">
                              <Icon icon={Checkmark} size={12} className="mt-1 text-text-1" />
                              <span>{s}</span>
                            </li>
                          ))}
                        </ul>
                        {prepBrief.sections.fitAnalysis.gapsToAddress.length > 0 && (
                          <Alert status="warn" size="sm">
                            <AlertTitle>Watchouts to address</AlertTitle>
                            <AlertDescription>
                              <ul className="space-y-1">
                                {prepBrief.sections.fitAnalysis.gapsToAddress.map((gap) => (
                                  <li key={gap}>{gap}</li>
                                ))}
                              </ul>
                            </AlertDescription>
                          </Alert>
                        )}
                        {isSafeExternalHttpsUrl(opportunity.officialUrl) && (
                          <div>
                            <a
                              href={opportunity.officialUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1.5 type-label-sm text-text-1 underline underline-offset-4"
                            >
                              <span>Source: {opportunity.domain}</span>
                              <Icon icon={Launch} size={12} />
                            </a>
                          </div>
                        )}
                      </div>

                      {/* Section 2: Your strongest angle */}
                      <div className="rule-row space-y-2.5 p-4">
                        <h3 className="type-label text-text-1">2. Your strongest angle</h3>
                        <p className="type-body-sm text-text-1">
                          {prepBrief.sections.positioningStrategy.angle}
                        </p>
                        <p className="type-body-sm text-text-2">
                          {prepBrief.sections.positioningStrategy.differentiator}
                        </p>
                        <ul className="space-y-1.5 type-body-sm text-text-2">
                          {prepBrief.sections.positioningStrategy.proofPoints.map((pt) => (
                            <li key={pt} className="flex items-start gap-2">
                              <Icon icon={Checkmark} size={12} className="mt-1 text-text-2" />
                              <span>{pt}</span>
                            </li>
                          ))}
                        </ul>
                      </div>

                      {/* Section 3: Tailored pitch & answer outline */}
                      <div className="rule-row space-y-3 p-4">
                        <h3 className="type-label text-text-1">
                          3. Tailored pitch &amp; answer outline
                        </h3>
                        <div className="space-y-3">
                          {prepBrief.sections.applicationOutline.map((item) => (
                            <div key={item.section} className="rule-row space-y-1.5 pb-3 last:pb-0">
                              <p className="type-label text-text-1">{item.section}</p>
                              <p className="type-body-sm text-text-2">{item.guidance}</p>
                              <div className="well rounded-soft px-3 py-2.5 type-body-sm text-text-1">
                                {item.draftStarter}
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>

                      {/* Section 4: Checklist & watchouts */}
                      <div className="space-y-3 p-4">
                        <h3 className="type-label text-text-1">4. Checklist &amp; watchouts</h3>
                        <ul className="space-y-2.5">
                          {prepBrief.sections.submissionChecklist.map((entry, idx) => {
                            const isChecked = Boolean(checkedItems[idx]);
                            return (
                              <li key={entry.item}>
                                <label className="flex cursor-pointer items-start gap-2.5 type-body-sm text-text-1">
                                  <Checkbox
                                    checked={isChecked}
                                    onCheckedChange={(checked) =>
                                      setCheckedItems((prev) => ({
                                        ...prev,
                                        [idx]: Boolean(checked),
                                      }))
                                    }
                                    className="mt-0.5"
                                  />
                                  <span className="flex flex-wrap items-center gap-1.5">
                                    <span className={isChecked ? 'line-through text-text-3' : undefined}>
                                      {entry.item}
                                    </span>
                                    {entry.required && <Badge size="sm">Required</Badge>}
                                  </span>
                                </label>
                              </li>
                            );
                          })}
                        </ul>
                      </div>
                    </PanelBody>
                  </>
                )}
              </Panel>
            </aside>
          </div>
        )}
      </main>
    </div>
  );
}
