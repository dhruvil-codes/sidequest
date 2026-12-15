import { useEffect, useRef, useState } from 'react';
import {
  CONTEXT_BILLING_URL,
  DEEP_PREP_CREDIT_COST,
  type PrepBriefDTO,
  type WorkspaceMessageDTO,
} from '../../../shared/types';
import { CheckCircle, Icon, Launch, Link as LinkIcon, MagicWand } from '@/components/quartz/icon';
import { Alert, AlertAction, AlertDescription, AlertTitle } from '@/components/quartz/ui/alert';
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
import { isSafeExternalHttpsUrl } from '../lib/format';
import { BrandMark } from './BrandMark';
import { ContextDevLogo } from './ContextDevLogo';

export interface WorkspaceThreadProps {
  messages: WorkspaceMessageDTO[];
  liveMessageIds: ReadonlySet<string>;
  sendingChat: boolean;
  scanningLinkLabel: string | null;
  confirmingPrepId: string | null;
  dismissedConfirmIds: ReadonlySet<string>;
  upgradeUrl?: string;
  onConfirmDeepPrep: (messageId: string, opportunityId: string, opportunityTitle: string) => Promise<void>;
  onCancelDeepPrep: (messageId: string) => void;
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
}: {
  brief: PrepBriefDTO;
  animate: boolean;
}) {
  const briefRef = useRef<HTMLDivElement>(null);
  const [checkedItems, setCheckedItems] = useState<Record<number, boolean>>({});

  useUiGeneration(briefRef, {
    enabled: animate,
    triggerKey: brief.id,
    variant: 'ui',
    mode: 'skeleton',
    duration: 2000,
    maxParts: 48,
  });

  const { fitAnalysis, positioningStrategy, applicationOutline, submissionChecklist } =
    brief.sections;

  return (
    <div ref={briefRef} data-testid={`in-thread-prep-brief-${brief.opportunityId}`}>
      <Card>
        <CardHeader className="items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Icon icon={MagicWand} size={16} className="text-text-2" />
            <CardTitle>Deep Prep Brief</CardTitle>
            <Badge variant="outline" size="sm">
              {brief.creditsSpent > 0 ? `${brief.creditsSpent} credits` : 'Cached'}
            </Badge>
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
  dismissedConfirmIds,
  upgradeUrl,
  onConfirmDeepPrep,
  onCancelDeepPrep,
}: WorkspaceThreadProps) {
  if (messages.length === 0 && !sendingChat && !scanningLinkLabel) {
    return null;
  }

  const billingHref = isSafeExternalHttpsUrl(upgradeUrl) ? upgradeUrl! : CONTEXT_BILLING_URL;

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

          // Assistant turn
          const confirmOppId =
            msg.kind === 'prep_confirm' && typeof msg.payload?.opportunityId === 'string'
              ? msg.payload.opportunityId
              : null;
          const confirmTitle =
            msg.kind === 'prep_confirm' && typeof msg.payload?.opportunityTitle === 'string'
              ? msg.payload.opportunityTitle
              : 'this opportunity';
          const confirmCost =
            msg.kind === 'prep_confirm' && typeof msg.payload?.creditsCost === 'number'
              ? msg.payload.creditsCost
              : DEEP_PREP_CREDIT_COST;
          const canAfford =
            msg.kind === 'prep_confirm' && typeof msg.payload?.canAfford === 'boolean'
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

                {/* Inline Deep Prep Credit Confirmation Card */}
                {msg.kind === 'prep_confirm' && confirmOppId && !isDismissed && (
                  canAfford ? (
                    <Card data-testid={`prep-confirm-card-${confirmOppId}`}>
                      <CardHeader>
                        <CardTitle>Confirm Deep Prep Brief</CardTitle>
                      </CardHeader>
                      <CardContent>
                        <p className="type-body-sm text-text-2">
                          Sidequest will run a tailored Context.dev research pass for{' '}
                          <span className="text-text-1">{confirmTitle}</span> using{' '}
                          <span className="text-text-1 data">{confirmCost} credits</span>. Once
                          generated, reopening it is free.
                        </p>
                      </CardContent>
                      <CardFooter className="gap-2">
                        <Button
                          variant="secondary"
                          size="sm"
                          className="context-connect-btn"
                          pending={confirmingPrepId === confirmOppId}
                          pendingLabel="Generating brief..."
                          onClick={() => {
                            void onConfirmDeepPrep(msg.id, confirmOppId, confirmTitle);
                          }}
                          data-testid={`confirm-prep-btn-${confirmOppId}`}
                        >
                          <ContextDevLogo className="h-3 w-auto" />
                          <span>Confirm ~{confirmCost} credits</span>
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
                    <Alert status="warn" data-testid="prep-low-credits-alert">
                      <AlertTitle>Low Context.dev credit balance</AlertTitle>
                      <AlertDescription>
                        A Deep Prep Brief requires {confirmCost} Context.dev credits. Top up your
                        Context.dev account to generate tailored application drafts.
                      </AlertDescription>
                      <AlertAction>
                        <Button
                          variant="secondary"
                          size="sm"
                          nativeButton={false}
                          role="link"
                          className="context-connect-btn"
                          render={
                            <a href={billingHref} target="_blank" rel="noopener noreferrer" />
                          }
                        >
                          <Icon icon={Launch} size={12} />
                          <span>Top up on Context.dev</span>
                        </Button>
                      </AlertAction>
                    </Alert>
                  )
                )}

                {/* In-Thread Deep Prep Brief */}
                {prepBrief && <InThreadPrepBrief brief={prepBrief} animate={isLive} />}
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
