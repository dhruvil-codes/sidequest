import { useState } from 'react';
import type { ReadinessAuditDTO, ResumeSummaryDTO } from '../../../shared/types';
import {
  CheckCircle,
  Checkmark,
  ChevronDown,
  ChevronUp,
  Copy,
  DocumentPdf,
  Icon,
  Upload,
  Warning,
} from '@/components/quartz/icon';
import { Badge } from '@/components/quartz/ui/badge';
import { Button } from '@/components/quartz/ui/button';
import { Progress } from '@/components/quartz/ui/progress';
import { toast } from '@/components/quartz/ui/toast';

export interface ReadinessAuditCardProps {
  readinessAudit: ReadinessAuditDTO;
  resumeSummary: ResumeSummaryDTO | null;
  uploadingResume?: boolean;
  onTriggerResumeUpload?: () => void;
}

const PROOF_CATEGORY_LABEL: Record<
  ReadinessAuditDTO['proofPoints'][number]['category'],
  string
> = {
  project: 'Project',
  metric: 'Metric',
  education: 'Background',
  award: 'Award',
  stack: 'Stack',
};

const SOURCE_LABEL: Record<
  ReadinessAuditDTO['proofPoints'][number]['evidenceSource'],
  string
> = {
  resume: 'Resume',
  github: 'GitHub',
  portfolio: 'Portfolio',
  linkedin: 'LinkedIn',
  x: 'X',
};

async function copyTextToClipboard(textValue: string): Promise<boolean> {
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(textValue);
      return true;
    }
    const ta = document.createElement('textarea');
    ta.value = textValue;
    ta.className = 'sr-only';
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    document.body.removeChild(ta);
    return true;
  } catch {
    return false;
  }
}

export function ReadinessAuditCard({
  readinessAudit,
  resumeSummary,
  uploadingResume = false,
  onTriggerResumeUpload,
}: ReadinessAuditCardProps) {
  const [expanded, setExpanded] = useState(true);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const passedCount = readinessAudit.checks.filter((c) => c.passed).length;
  const totalChecks = readinessAudit.checks.length;

  const handleCopyProofPoint = async (id: string, headline: string, detail: string) => {
    const content = detail.toLowerCase().includes(headline.toLowerCase())
      ? detail
      : `${headline}: ${detail}`;
    const ok = await copyTextToClipboard(content);
    if (ok) {
      setCopiedId(id);
      toast.success('Proof point copied');
      window.setTimeout(() => {
        setCopiedId((prev) => (prev === id ? null : prev));
      }, 1800);
    } else {
      toast.warn('Could not copy automatically.');
    }
  };

  return (
    <section
      className="frame rounded-frame bg-page overflow-hidden"
      data-testid="readiness-audit-card"
    >
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-5">
        <div className="flex flex-wrap items-center gap-3 min-w-0">
          <div className="flex items-baseline gap-2">
            <h2 className="type-label text-text-1">Application Readiness Audit</h2>
            <span
              className="type-label text-text-1 data"
              data-testid="readiness-score-value"
            >
              {readinessAudit.readinessScore}/100
            </span>
          </div>

          <Badge variant="outline" size="sm">
            {passedCount}/{totalChecks} checks met
          </Badge>

          {resumeSummary ? (
            <Badge variant="secondary" size="sm" data-testid="resume-parsed-badge">
              <Icon icon={DocumentPdf} size={12} />
              <span>
                {resumeSummary.fileName} ({resumeSummary.wordCount.toLocaleString('en-US')} words)
              </span>
            </Badge>
          ) : (
            <Badge variant="outline" size="sm">
              0 credits, computed from scanned links
            </Badge>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {!readinessAudit.hasResume && onTriggerResumeUpload && (
            <Button
              variant="secondary"
              size="xs"
              pending={uploadingResume}
              pendingLabel="Parsing..."
              onClick={onTriggerResumeUpload}
            >
              <Icon icon={Upload} size={12} />
              <span>Add Resume (1 cr)</span>
            </Button>
          )}
          <Button
            variant="ghost"
            size="xs"
            onClick={() => setExpanded((prev) => !prev)}
            aria-expanded={expanded}
            data-testid="readiness-audit-toggle"
          >
            <span>{expanded ? 'Hide details' : 'Show details'}</span>
            <Icon icon={expanded ? ChevronUp : ChevronDown} size={12} />
          </Button>
        </div>
      </div>

      {/* Meter bar */}
      <div className="px-4 pb-3.5 sm:px-5">
        <Progress
          value={readinessAudit.readinessScore}
          max={100}
          aria-label={`Application readiness score ${readinessAudit.readinessScore} out of 100`}
        />
      </div>

      {/* Expanded 2-column checklist + Proof-Point Bank */}
      {expanded && (
        <div className="grid grid-cols-1 divide-y divide-hair border-t border-hair lg:grid-cols-2 lg:divide-y-0 lg:divide-x">
          {/* Left: 6-item Readiness Checklist & Top Gaps */}
          <div className="p-4 sm:p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="type-label-sm text-text-3">6-point readiness checklist</h3>
              {readinessAudit.gaps.length > 0 ? (
                <span className="type-label-sm text-warn-text data" data-status="warn">
                  {readinessAudit.gaps.length} gap{readinessAudit.gaps.length === 1 ? '' : 's'} to tighten
                </span>
              ) : (
                <span className="type-label-sm text-text-2">All signals verified</span>
              )}
            </div>

            <ul className="divide-y divide-hair border-y border-hair">
              {readinessAudit.checks.map((item) => (
                <li
                  key={item.id}
                  className="flex items-start gap-2.5 py-2.5"
                  data-testid={`readiness-check-${item.id}`}
                >
                  <span
                    className="mt-0.5 shrink-0"
                    data-status={item.passed ? undefined : 'warn'}
                    aria-label={item.passed ? 'Passed' : 'Gap'}
                  >
                    {item.passed ? (
                      <Icon icon={CheckCircle} size={12} className="text-text-1" />
                    ) : (
                      <Icon icon={Warning} size={12} className="text-warn-text" />
                    )}
                  </span>
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="type-label text-text-1">{item.label}</span>
                      <span className="type-label-sm text-text-3 data">+{item.impactWeight}</span>
                    </div>
                    {!item.passed && (
                      <p className="type-body-sm text-text-2">{item.hint}</p>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          </div>

          {/* Right: Reusable Proof-Point Bank */}
          <div className="p-4 sm:p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="type-label-sm text-text-3">Reusable Proof-Point Bank</h3>
              <span className="type-label-sm text-text-3 data">
                {readinessAudit.proofPoints.length} ready to paste
              </span>
            </div>

            {readinessAudit.proofPoints.length === 0 ? (
              <p className="type-body-sm text-text-2">
                Scan a public profile or upload a PDF/DOCX resume to extract reusable metrics and
                project highlights for grant and fellowship applications.
              </p>
            ) : (
              <ul className="space-y-2.5">
                {readinessAudit.proofPoints.map((pt) => {
                  const isCopied = copiedId === pt.id;
                  return (
                    <li
                      key={pt.id}
                      className="rounded-soft border border-hair bg-well p-3 space-y-1.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                          <Badge variant="outline" size="sm">
                            {PROOF_CATEGORY_LABEL[pt.category]}
                          </Badge>
                          <span className="type-label text-text-1">{pt.headline}</span>
                          <span className="type-label-sm text-text-3">
                            {SOURCE_LABEL[pt.evidenceSource]}
                          </span>
                        </div>
                        <Button
                          variant="secondary"
                          size="xs"
                          onClick={() => {
                            void handleCopyProofPoint(pt.id, pt.headline, pt.detail);
                          }}
                          data-testid={`copy-proof-point-${pt.id}`}
                        >
                          <Icon icon={isCopied ? Checkmark : Copy} size={12} />
                          <span>{isCopied ? 'Copied' : 'Copy'}</span>
                        </Button>
                      </div>
                      <p className="type-body-sm text-text-2">{pt.detail}</p>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
