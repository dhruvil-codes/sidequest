import { useEffect, useRef, useState } from 'react';
import type { ScanStatusDTO } from '../../../shared/types';
import {
  CheckCircle,
  ChevronDown,
  ChevronUp,
  ErrorOutline,
  Icon,
} from '@/components/quartz/icon';
import { Button } from '@/components/quartz/ui/button';
import { Status } from '@/components/quartz/ui/status';

export interface TraceLogLine {
  id: string;
  step: number;
  text: string;
  timestamp: string;
}

export interface ScanReasoningTraceProps {
  scanning: boolean;
  scanStatus: ScanStatusDTO;
  activeLabel: string;
  traceLines: TraceLogLine[];
  resultCount: number;
  filteredExpiredCount: number;
  totalMatchedValueLabel: string;
  errorMessage: string | null;
}

export function ScanReasoningTrace({
  scanning,
  scanStatus,
  activeLabel,
  traceLines,
  resultCount,
  filteredExpiredCount,
  totalMatchedValueLabel,
  errorMessage,
}: ScanReasoningTraceProps) {
  const [expanded, setExpanded] = useState(false);
  const [displayedLabel, setDisplayedLabel] = useState(activeLabel);
  const viewportRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setDisplayedLabel(activeLabel);
  }, [activeLabel]);

  useEffect(() => {
    if (viewportRef.current) {
      viewportRef.current.scrollTop = viewportRef.current.scrollHeight;
    }
  }, [traceLines.length]);

  const hasHistory = traceLines.length > 0 || scanStatus.status === 'completed';

  if (!scanning && !hasHistory && !errorMessage) {
    return null;
  }

  return (
    <section
      className="frame rounded-frame bg-page overflow-hidden"
      data-testid="scan-reasoning-trace"
      data-scanning={scanning ? 'true' : 'false'}
    >
      {/* Header row: Jakub thinking-states shimmer while scanning, collapsible summary pill once complete */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-b border-hair">
        <div className="flex min-w-0 items-center gap-3">
          {scanning ? (
            <>
              <Status status="running" />
              <span className="t-think type-label text-text-1" role="status" aria-live="polite">
                <span className="t-think-sizer" aria-hidden="true">
                  Verifying open deadlines and eligibility...
                </span>
                <span className="t-think-text" data-text={displayedLabel}>
                  {displayedLabel}
                </span>
              </span>
            </>
          ) : errorMessage ? (
            <div className="flex items-center gap-2" data-status="fail">
              <Icon icon={ErrorOutline} size={16} className="text-fail-text" />
              <span className="type-label text-fail-text">{errorMessage}</span>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1" data-testid="scan-trace-summary">
              <span className="inline-flex items-center gap-2 type-label text-text-1">
                <Icon icon={CheckCircle} size={16} className="text-text-2" />
                <span>Scan complete</span>
              </span>
              <span className="type-body-sm text-text-1 data">
                {resultCount} verified open opportunit{resultCount === 1 ? 'y' : 'ies'}
              </span>
              {totalMatchedValueLabel ? (
                <span className="type-body-sm text-text-2 data">
                  {totalMatchedValueLabel} matched
                </span>
              ) : null}
              {filteredExpiredCount > 0 ? (
                <span className="type-body-sm text-text-3 data">
                  {filteredExpiredCount} expired dropped
                </span>
              ) : null}
            </div>
          )}
        </div>

        {!scanning && traceLines.length > 0 && (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setExpanded((prev) => !prev)}
            data-testid="toggle-scan-trace"
          >
            <span>{expanded ? 'Hide trace' : 'Show trace'}</span>
            <Icon icon={expanded ? ChevronUp : ChevronDown} size={12} />
          </Button>
        )}
      </div>

      {/* Step progress strip while scanning or expanded */}
      {(scanning || expanded) && (
        <div className="px-4 py-3 space-y-3">
          <ol className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {scanStatus.steps.map((step) => (
              <li
                key={step.step}
                className="flex items-center gap-2 type-body-sm"
                data-step-state={step.state}
              >
                <span className="type-label-sm text-text-3 data">0{step.step}</span>
                {step.state === 'active' ? (
                  <span className="t-shimmer truncate" data-text={step.label}>
                    {step.label}
                  </span>
                ) : (
                  <span
                    className={
                      step.state === 'done'
                        ? 'text-text-1 truncate'
                        : step.state === 'error'
                          ? 'text-fail-text truncate'
                          : 'text-text-3 truncate'
                    }
                  >
                    {step.label}
                  </span>
                )}
              </li>
            ))}
          </ol>

          {/* Jakub reasoning-stream masked live step log */}
          {traceLines.length > 0 && (
            <div className="t-reason rounded-soft bg-well border border-hair px-3 py-2">
              <div
                ref={viewportRef}
                className={scanning ? 't-reason-viewport' : 't-reason-viewport-open'}
                data-testid="scan-trace-log"
              >
                <div className="space-y-1 py-1">
                  {traceLines.map((line) => (
                    <div
                      key={line.id}
                      className="flex items-baseline gap-2 type-code-sm text-text-2"
                    >
                      <span className="text-text-3 shrink-0 data">[{line.step}/4]</span>
                      <span className="break-words">{line.text}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* Jakub skeleton-reveal placeholder slots while waiting for first results */}
          {scanning && resultCount === 0 && (
            <div className="t-skel pt-1" data-testid="scan-skeleton-placeholder">
              <div className="t-skel-skeleton is-pulsing grid grid-cols-1 gap-3 md:grid-cols-3">
                <div className="h-24 rounded-soft bg-well border border-hair" />
                <div className="h-24 rounded-soft bg-well border border-hair" />
                <div className="h-24 rounded-soft bg-well border border-hair" />
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
