import { useEffect, useRef, useState } from 'react';
import {
  FAST_PREP_CREDIT_COST,
  ULTRA_PREP_CREDIT_COST,
  type PrepBriefDTO,
  type PrepBriefMode,
  type UsageDTO,
  type WorkspaceMessageDTO,
} from '../../../shared/types';
import { CheckCircle, Flash, Icon, Link as LinkIcon, MagicWand } from '@/components/quartz/icon';
import { Badge } from '@/components/quartz/ui/badge';
import { Button } from '@/components/quartz/ui/button';
import {
  Card,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/quartz/ui/card';
import { Checkbox } from '@/components/quartz/ui/checkbox';
import { CopyButton } from '@/components/quartz/ui/copy-button';
import { Status } from '@/components/quartz/ui/status';
import { useUiGeneration, useUiScanOverlay } from '../hooks/useUiGeneration';
import { BrandMark } from './BrandMark';
import { ContextDevLogo } from './ContextDevLogo';
import { UpgradeContextCard } from './UpgradeContextCard';

export interface WorkspaceThreadProps {
  messages: WorkspaceMessageDTO[];
  liveMessageIds: ReadonlySet<string>;
  sendingChat: boolean;
  scanningLinkLabel: string | null;
  confirmingPrepId: string | null;
  confirmingPrepMode?: PrepBriefMode | null;
  upgradingPrepId?: string | null;
  dismissedConfirmIds: ReadonlySet<string>;
  usage?: UsageDTO | null;
  onConfirmDeepPrep: (
    messageId: string,
    opportunityId: string,
    opportunityTitle: string,
    mode: PrepBriefMode
  ) => Promise<void>;
  onUpgradeBriefToUltra?: (opportunityId: string) => Promise<void>;
  onCancelDeepPrep: (messageId: string) => void;
  onRefreshBalance?: () => void;
}

function StreamingText({ text, animate }: { text: string; animate: boolean }) {
  const words = text.trim().split(/\s+/);
  const [visibleCount, setVisibleCount] = useState(animate ? 0 : words.length);

  useEffect(() => {
    if (!animate) {
      setVisibleCount(words.length);
      return;
    }
    const reduced =
      typeof window !== 'undefined' &&
      (Boolean(document.querySelector('[data-force-reduced-motion]')) ||
        window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    if (reduced) {
      setVisibleCount(words.length);
      return;
    }

    setVisibleCount(0);
    let idx = 0;
    const timer = window.setInterval(() => {
      idx += 2;
      if (idx >= words.length) {
        setVisibleCount(words.length);
        window.clearInterval(timer);
      } else {
        setVisibleCount(idx);
      }
    }, 36);

    return () => window.clearInterval(timer);
  }, [text, animate, words.length]);

  if (!animate) {
    return <p className="type-body text-text-1">{text}</p>;
  }

  return (
    <p className="type-body text-text-1">
      {words.map((word, idx) => (
        <span key={`${idx}-${word}`}>
          <span className={idx < visibleCount ? 't-stream-w is-in' : 't-stream-w'}>
            {word}
          </span>
          {idx < words.length - 1 ? ' ' : ''}
        </span>
      ))}
    </p>
  );
}

function ScanningLinkCard({ label }: { label: string }) {
  const cardRef = useRef<HTMLDivElement>(null);
  useUiScanOverlay(cardRef, true);

  return (
    <div
      ref={cardRef}
      className="frame rounded-frame bg-page p-4 space-y-2"
      data-testid="chat-scan-overlay-card"
    >
      <div className="flex items-center gap-2">
        <Status status="running" />
        <span className="t-shimmer type-label" data-text={`Scraping ${label} via Context.dev...`}>
          Scraping {label} via Context.dev...
        </span>
      </div>
      <p className="type-body-sm text-text-2">
        Extracting startups, repos, and stack signals to update your Builder-to-Opportunity graph.
      </p>
    </div>
  );
}

function InThreadPrepBrief({
  brief,
  animate,
  upgrading,
  onUpgradeToUltra,
}: {
  brief: PrepBriefDTO;
  animate: boolean;
  upgrading: boolean;
  onUpgradeToUltra?: (opportunityId: string) => Promise<void>;
}) {
  const briefRef = useRef<HTMLDivElement>(null);
  const [checkedItems, setCheckedItems] = useState<Record<number, boolean>>({});

  useUiGeneration(briefRef, {
    enabled: animate,
    triggerKey: `${brief.id}-${brief.mode}`,
    variant: 'ui',
    mode: 'skeleton',
    duration: 2000,
    maxParts: 48,
  });

  const { fitAnalysis, positioningStrategy, applicationOutline, submissionChecklist } =
    brief.sections;
  const isUltra = brief.mode === 'ultra';

  return (
    <div
      ref={briefRef}
      data-testid={`in-thread-prep-brief-${brief.opportunityId}`}
      data-prep-mode={brief.mode}
    >
      <Card>
        <CardHeader className="items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <Icon icon={isUltra ? MagicWand : Flash} size={16} className="text-text-2" />
            <CardTitle>{isUltra ? 'Ultra Deep Research Brief' : 'Fast Prep Brief'}</CardTitle>
            <Badge variant="outline" size="sm">
              {isUltra ? `Ultra · ${ULTRA_PREP_CREDIT_COST} cr` : `Fast · ${FAST_PREP_CREDIT_COST} cr`}
            </Badge>
            {brief.creditsSpent === 0 && (
              <Badge variant="secondary" size="sm">
                Cached
              </Badge>
            )}
          </div>
          <CopyButton value={brief.markdown} label="full brief" showLabel size="sm" />
        </CardHeader>

        <CardContent className="space-y-6">
          {/* 1. Fit Analysis */}
          <div className="space-y-2.5">
            <h4 className="type-heading-xs text-text-1">1. Fit analysis</h4>
            <p className="type-body text-text-1">{fitAnalysis.verdict}</p>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 pt-1">
              <div className="space-y-1.5">
                <div className="type-label-sm text-text-3">Strengths to lead with</div>
                <ul className="space-y-1.5 type-body-sm text-text-2">
                  {fitAnalysis.strengths.map((item) => (
                    <li key={item} className="flex items-start gap-2">
                      <Icon icon={CheckCircle} size={12} className="mt-1 text-text-2 shrink-0" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <div className="space-y-1.5">
                <div className="type-label-sm text-text-3">Gaps to address</div>
                <ul className="space-y-1.5 type-body-sm text-text-2">
                  {fitAnalysis.gapsToAddress.map((item) => (
                    <li key={item} className="flex items-start gap-2">
                      <span className="text-text-3 shrink-0">-</span>
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>

          {/* 2. Positioning Strategy */}
          <div className="space-y-2.5 border-t border-hair pt-5">
            <h4 className="type-heading-xs text-text-1">2. Positioning strategy</h4>
            <p className="type-body text-text-1">{positioningStrategy.angle}</p>
            <p className="type-body-sm text-text-2">
              Differentiator: {positioningStrategy.differentiator}
            </p>
            {positioningStrategy.proofPoints.length > 0 && (
              <div className="space-y-1.5 pt-1">
                <div className="type-label-sm text-text-3">Proof points to cite</div>
                <ul className="space-y-1.5 type-body-sm text-text-2">
                  {positioningStrategy.proofPoints.map((point) => (
                    <li key={point} className="flex items-start gap-2 min-w-0">
                      <Icon icon={CheckCircle} size={12} className="mt-1 text-text-2 shrink-0" />
                      <span className="min-w-0 break-words">{point}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          {/* 3. Application Outline with Copyable Draft Starters */}
          <div className="space-y-3 border-t border-hair pt-5">
            <h4 className="type-heading-xs text-text-1">3. Application outline &amp; draft starters</h4>
            <div className="space-y-3">
              {applicationOutline.map((part) => (
                <div key={part.section} className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="type-label text-text-1">{part.section}</span>
                    <CopyButton
                      value={part.draftStarter}
                      label={`${part.section} draft`}
                      showLabel
                      size="sm"
                      variant="ghost"
                    />
                  </div>
                  <p className="type-body-sm text-text-2">{part.guidance}</p>
                  <pre className="whitespace-pre-wrap rounded-soft bg-well border border-hair p-3 type-body-sm text-text-1">
                    {part.draftStarter}
                  </pre>
                </div>
              ))}
            </div>
          </div>

          {/* 4. Interactive Submission Checklist */}
          <div className="space-y-2.5 border-t border-hair pt-5">
            <h4 className="type-heading-xs text-text-1">4. Submission checklist</h4>
            <div className="space-y-2">
              {submissionChecklist.map((entry, idx) => {
                const checked = Boolean(checkedItems[idx]);
                const checkboxId = `prep-check-${brief.id}-${idx}`;
                return (
                  <div key={entry.item} className="flex items-start gap-2.5">
                    <Checkbox
                      id={checkboxId}
                      checked={checked}
                      onCheckedChange={(val) =>
                        setCheckedItems((prev) => ({ ...prev, [idx]: Boolean(val) }))
                      }
                    />
                    <label
                      htmlFor={checkboxId}
                      className={
                        checked
                          ? 'type-body-sm text-text-3 line-through cursor-pointer'
                          : 'type-body-sm text-text-1 cursor-pointer'
                      }
                    >
                      <span>{entry.item}</span>
                      {entry.required && (
                        <span className="ms-2 type-label-sm text-text-3">(Required)</span>
                      )}
                    </label>
                  </div>
                );
              })}
            </div>
          </div>
        </CardContent>

        {/* Upgrade from Fast (11 cr) to Ultra Deep Research (100 cr) in place */}
        {!isUltra && onUpgradeToUltra && (
          <CardFooter className="flex-col items-start gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-0.5 min-w-0">
              <p className="type-label text-text-1">Want deeper portal &amp; rubric research?</p>
              <p className="type-body-sm text-text-2">
                Ultra Deep Research ({ULTRA_PREP_CREDIT_COST} cr) pulls sponsor blogs, past winners,
                and builds a full tailored proposal in place.
              </p>
            </div>
            <Button
              variant="secondary"
              size="sm"
              className="context-connect-btn shrink-0"
              pending={upgrading}
              pendingLabel="Upgrading to Ultra..."
              onClick={() => {
                void onUpgradeToUltra(brief.opportunityId);
              }}
              data-testid={`upgrade-prep-ultra-${brief.opportunityId}`}
            >
              <Icon icon={MagicWand} size={12} />
              <span>Upgrade to Ultra Deep Research ({ULTRA_PREP_CREDIT_COST} cr)</span>
            </Button>
          </CardFooter>
        )}
      </Card>
    </div>
  );
}

export function WorkspaceThread({
  messages,
  liveMessageIds,
  sendingChat,
  scanningLinkLabel,
  confirmingPrepId,
  confirmingPrepMode,
  upgradingPrepId,
  dismissedConfirmIds,
  usage = null,
  onConfirmDeepPrep,
  onUpgradeBriefToUltra,
  onCancelDeepPrep,
  onRefreshBalance,
}: WorkspaceThreadProps) {
  if (messages.length === 0 && !sendingChat && !scanningLinkLabel) {
    return null;
  }

  return (
    <section
      className="space-y-4 border-t border-hair pt-6"
      aria-label="Conversation thread"
      data-testid="workspace-thread"
    >
      <div className="flex items-center justify-between">
        <h2 className="type-heading-xs text-text-1">Agent thread</h2>
        <span className="type-body-sm text-text-3 data">
          {messages.length} message{messages.length === 1 ? '' : 's'}
        </span>
      </div>

      <div className="space-y-4">
        {messages.map((msg) => {
          const isUser = msg.role === 'user';
          const isLive = liveMessageIds.has(msg.id);

          if (isUser) {
            const urls = Array.isArray(msg.payload?.urls)
              ? (msg.payload?.urls as string[])
              : [];
            return (
              <div
                key={msg.id}
                className="flex justify-end"
                data-testid={`thread-msg-user-${msg.id}`}
              >
                <div className="max-w-2xl frame rounded-frame bg-well px-4 py-3 space-y-2">
                  <p className="type-body text-text-1">{msg.text}</p>
                  {urls.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {urls.map((url) => (
                        <Badge key={url} variant="outline" size="sm">
                          <Icon icon={LinkIcon} size={12} />
                          <span>{url.replace(/^https?:\/\//, '')}</span>
                        </Badge>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            );
          }

          const confirmOppId =
            msg.kind === 'prep_confirm' && typeof msg.payload?.opportunityId === 'string'
              ? msg.payload.opportunityId
              : null;
          const confirmTitle =
            msg.kind === 'prep_confirm' && typeof msg.payload?.opportunityTitle === 'string'
              ? msg.payload.opportunityTitle
              : 'this opportunity';
          const canAffordFast = usage
            ? usage.canRunFastPrep
            : msg.kind === 'prep_confirm' && typeof msg.payload?.canAfford === 'boolean'
              ? msg.payload.canAfford
              : true;
          const isDismissed = dismissedConfirmIds.has(msg.id);

          const prepBrief =
            msg.kind === 'prep_brief' &&
            msg.payload?.prepBrief &&
            typeof msg.payload.prepBrief === 'object'
              ? (msg.payload.prepBrief as PrepBriefDTO)
              : null;

          return (
            <div
              key={msg.id}
              className="flex items-start gap-3"
              data-testid={`thread-msg-assistant-${msg.id}`}
            >
              <span
                className="mt-0.5 inline-flex size-6 shrink-0 items-center justify-center rounded-soft bg-ink text-text-inverse"
                aria-hidden="true"
              >
                <BrandMark variant="mark" size="sm" />
              </span>

              <div className="min-w-0 flex-1 space-y-3">
                <div className="space-y-1">
                  <StreamingText text={msg.text} animate={isLive} />
                  {typeof msg.creditsSpent === 'number' && msg.creditsSpent > 0 && (
                    <div className="inline-flex items-center gap-1.5 type-label-sm text-text-3 data">
                      <ContextDevLogo className="h-2.5 w-auto context-brand-mark" />
                      <span>{msg.creditsSpent} Context.dev credits used</span>
                    </div>
                  )}
                </div>

                {/* Inline Fast Prep (11 cr) / Ultra Deep Research (100 cr) Confirmation Card */}
                {msg.kind === 'prep_confirm' && confirmOppId && !isDismissed && (
                  canAffordFast ? (
                    <Card data-testid={`prep-confirm-card-${confirmOppId}`}>
                      <CardHeader>
                        <CardTitle>Choose Prep Brief depth for {confirmTitle}</CardTitle>
                      </CardHeader>
                      <CardContent className="space-y-3">
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                          <div className="rounded-soft border border-frame bg-page p-3 space-y-1">
                            <div className="flex items-center justify-between gap-2">
                              <span className="type-label text-text-1">Fast Prep (Default)</span>
                              <Badge variant="outline" size="sm">
                                <span className="data">{FAST_PREP_CREDIT_COST} credits</span>
                              </Badge>
                            </div>
                            <p className="type-body-sm text-text-2">
                              Instant fit analysis, positioning strategy, and copyable draft opener.
                              Reopening is free.
                            </p>
                          </div>

                          <div className="rounded-soft border border-hair bg-well p-3 space-y-1">
                            <div className="flex items-center justify-between gap-2">
                              <span className="type-label text-text-1">Ultra Deep Research</span>
                              <Badge variant="outline" size="sm">
                                <span className="data">{ULTRA_PREP_CREDIT_COST} credits</span>
                              </Badge>
                            </div>
                            <p className="type-body-sm text-text-2">
                              Deep portal and rubric research across sponsor blogs and past winners
                              plus a comprehensive tailored proposal.
                            </p>
                          </div>
                        </div>
                      </CardContent>
                      <CardFooter className="flex-wrap gap-2">
                        <Button
                          variant="primary"
                          size="sm"
                          pending={
                            confirmingPrepId === confirmOppId && confirmingPrepMode === 'fast'
                          }
                          pendingLabel="Generating Fast Prep..."
                          disabled={confirmingPrepId === confirmOppId}
                          onClick={() => {
                            void onConfirmDeepPrep(msg.id, confirmOppId, confirmTitle, 'fast');
                          }}
                          data-testid={`confirm-prep-btn-${confirmOppId}`}
                        >
                          <Icon icon={Flash} size={12} />
                          <span>Fast Prep ({FAST_PREP_CREDIT_COST} credits)</span>
                        </Button>

                        <Button
                          variant="secondary"
                          size="sm"
                          className="context-connect-btn"
                          pending={
                            confirmingPrepId === confirmOppId && confirmingPrepMode === 'ultra'
                          }
                          pendingLabel="Running Ultra Research..."
                          disabled={confirmingPrepId === confirmOppId}
                          onClick={() => {
                            void onConfirmDeepPrep(msg.id, confirmOppId, confirmTitle, 'ultra');
                          }}
                          data-testid={`confirm-ultra-prep-btn-${confirmOppId}`}
                        >
                          <ContextDevLogo className="h-3 w-auto" />
                          <span>Ultra Deep Research ({ULTRA_PREP_CREDIT_COST} credits)</span>
                        </Button>

                        <Button
                          variant="ghost"
                          size="sm"
                          disabled={confirmingPrepId === confirmOppId}
                          onClick={() => onCancelDeepPrep(msg.id)}
                          data-testid={`cancel-prep-btn-${confirmOppId}`}
                        >
                          Cancel
                        </Button>
                      </CardFooter>
                    </Card>
                  ) : (
                    <UpgradeContextCard
                      reason="usage_exceeded"
                      usage={usage}
                      requiredCredits={FAST_PREP_CREDIT_COST}
                      onRefreshBalance={onRefreshBalance}
                    />
                  )
                )}

                {/* In-Thread Prep Brief */}
                {prepBrief && (
                  <InThreadPrepBrief
                    brief={prepBrief}
                    animate={isLive}
                    upgrading={upgradingPrepId === prepBrief.opportunityId}
                    onUpgradeToUltra={onUpgradeBriefToUltra}
                  />
                )}
              </div>
            </div>
          );
        })}

        {/* Active URL scrape scan overlay or chat thinking indicator */}
        {scanningLinkLabel ? (
          <ScanningLinkCard label={scanningLinkLabel} />
        ) : sendingChat ? (
          <div className="flex items-center gap-3" data-testid="chat-thinking-indicator">
            <span
              className="inline-flex size-6 shrink-0 items-center justify-center rounded-soft bg-ink text-text-inverse"
              aria-hidden="true"
            >
              <BrandMark variant="mark" size="sm" />
            </span>
            <span className="t-shimmer type-label" data-text="Working on your request...">
              Working on your request...
            </span>
          </div>
        ) : null}
      </div>
    </section>
  );
}
