import { useRef, useState } from 'react';
import type { ShareCardDTO } from '../../../shared/types';
import {
  Checkmark,
  Copy,
  Download,
  Icon,
} from '@/components/quartz/icon';
import { Button } from '@/components/quartz/ui/button';
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/quartz/ui/dialog';
import { toast } from '@/components/quartz/ui/toast';
import { sendTelemetryEvent } from '../lib/api';
import { CATEGORY_KIND } from '../lib/categoryKind';
import { CATEGORY_LABELS, formatCompactUsd, getInitials } from '../lib/format';
import {
  buildSharePostTemplate,
  renderShareCardPngBlob,
  serializeShareCardSvg,
  triggerBlobDownload,
} from '../lib/shareCardSvg';

export interface ShareCardModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  shareCard: ShareCardDTO;
}

function truncateSvgLabel(value: string, maxChars: number): string {
  if (value.length <= maxChars) return value;
  return `${value.slice(0, Math.max(4, maxChars - 1)).trimEnd()}...`;
}

export function ShareCardModal({
  open,
  onOpenChange,
  shareCard,
}: ShareCardModalProps) {
  const svgRef = useRef<SVGSVGElement>(null);
  const [exportingPng, setExportingPng] = useState(false);
  const [copiedPost, setCopiedPost] = useState(false);

  const handleLabel = shareCard.handle.startsWith('@')
    ? shareCard.handle
    : `@${shareCard.handle}`;
  const valueLabel = formatCompactUsd(shareCard.totalMatchedValueUsd);
  const safeSlug = shareCard.handle.replace(/[^a-z0-9_-]/gi, '').toLowerCase() || 'builder';

  const handleDownloadPng = async () => {
    if (!svgRef.current || exportingPng) return;
    setExportingPng(true);
    try {
      const pngBlob = await renderShareCardPngBlob(svgRef.current);
      triggerBlobDownload(pngBlob, `sidequest-card-${safeSlug}.png`);
      sendTelemetryEvent('share_card_exported');
      toast.success('Sidequest Card PNG downloaded');
    } catch (err) {
      toast.fail(
        err instanceof Error ? err.message : 'Could not export PNG right now.'
      );
    } finally {
      setExportingPng(false);
    }
  };

  const handleDownloadSvg = () => {
    if (!svgRef.current) return;
    try {
      const svgMarkup = serializeShareCardSvg(svgRef.current);
      const blob = new Blob([svgMarkup], { type: 'image/svg+xml;charset=utf-8' });
      triggerBlobDownload(blob, `sidequest-card-${safeSlug}.svg`);
      sendTelemetryEvent('share_card_exported');
      toast.success('Sidequest Card SVG downloaded');
    } catch {
      toast.fail('Could not export SVG right now.');
    }
  };

  const handleCopyPost = async () => {
    const postText = buildSharePostTemplate(shareCard);
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(postText);
      } else {
        const ta = document.createElement('textarea');
        ta.value = postText;
        ta.className = 'sr-only';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      sendTelemetryEvent('share_card_exported');
      setCopiedPost(true);
      toast.success('Post copied for X / LinkedIn');
      window.setTimeout(() => setCopiedPost(false), 2000);
    } catch {
      toast.warn('Could not copy automatically.');
    }
  };

  const topCategories = shareCard.categoriesBreakdown.slice(0, 4);
  const topMatches = shareCard.topMatches.slice(0, 3);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="lg" data-testid="share-card-modal">
        <DialogHeader>
          <DialogTitle>Share your Sidequest Card</DialogTitle>
          <DialogDescription>
            0 credits. Export a vector card of your verified non-dilutive opportunity map for X or
            LinkedIn.
          </DialogDescription>
        </DialogHeader>

        <DialogBody className="space-y-4">
          <div className="frame rounded-frame bg-well p-2 sm:p-3 overflow-hidden">
            <svg
              ref={svgRef}
              viewBox="0 0 1200 630"
              role="img"
              aria-label={`Sidequest Card for ${handleLabel}: ${valueLabel} across ${shareCard.matchedCount} verified open calls, readiness score ${shareCard.readinessScore} out of 100`}
              className="w-full h-auto block rounded-soft"
              data-testid="share-card-svg"
            >
              {/* Outer editorial paper surface */}
              <rect x="0" y="0" width="1200" height="630" className="fill-page" />
              {/* Inner architectural frame */}
              <rect
                x="28"
                y="28"
                width="1144"
                height="574"
                rx="14"
                strokeWidth="1.5"
                className="fill-page stroke-frame"
              />

              {/* Subtle architectural hairline dividers */}
              <line x1="28" y1="112" x2="1172" y2="112" strokeWidth="1" className="stroke-hair" />
              <line x1="656" y1="112" x2="656" y2="540" strokeWidth="1" className="stroke-hair" />
              <line x1="28" y1="540" x2="1172" y2="540" strokeWidth="1" className="stroke-hair" />

              {/* Top Bar: Sidequest pure vector double-chevron mark + wordmark */}
              <g transform="translate(64 56) scale(0.30)" className="fill-text-1">
                <path d="M0 0H42L82 50 42 100H0L40 50Z" />
                <path d="M53 0H95L135 50 95 100H53L93 50Z" />
              </g>
              <text x="116" y="79" className="fill-text-1 type-heading-sm">
                sidequest
              </text>

              {/* Handle & Readiness Score Badge */}
              <text x="656" y="78" className="fill-text-2 type-label">
                {truncateSvgLabel(handleLabel, 32)}
              </text>

              <g data-kind="run">
                <rect
                  x="958"
                  y="53"
                  width="178"
                  height="36"
                  rx="8"
                  strokeWidth="1"
                  className="fill-accent-tint stroke-accent-line"
                />
                <text
                  x="1047"
                  y="76"
                  textAnchor="middle"
                  className="fill-accent-label type-label"
                >
                  Readiness {shareCard.readinessScore}/100
                </text>
              </g>

              {/* Left Column: Hero Matched Value & Verified Count + Category Pills */}
              <text x="64" y="162" className="fill-text-3 type-label">
                Matched non-dilutive opportunity pool
              </text>
              <text x="64" y="246" className="fill-text-1 type-display-xl">
                {valueLabel}
              </text>
              <text x="64" y="290" className="fill-text-2 type-heading-xs">
                {shareCard.matchedCount} verified open call{shareCard.matchedCount === 1 ? '' : 's'}
                {shareCard.topMatchScore > 0 ? `, Top fit ${shareCard.topMatchScore}%` : ''}
              </text>

              {/* Category Pills (pure Quartz vector tags) */}
              <text x="64" y="352" className="fill-text-3 type-label-sm">
                Matched categories
              </text>
              {topCategories.map((cat, idx) => {
                const col = idx % 2;
                const row = Math.floor(idx / 2);
                const x = 64 + col * 276;
                const y = 372 + row * 68;
                const catLabel = truncateSvgLabel(CATEGORY_LABELS[cat.category], 20);
                const catVal = formatCompactUsd(cat.valueUsd);
                return (
                  <g key={cat.category} data-kind={cat.quartzKind}>
                    <rect
                      x={x}
                      y={y}
                      width="260"
                      height="52"
                      rx="8"
                      strokeWidth="1"
                      className="fill-accent-wash stroke-accent-line"
                    />
                    <rect
                      x={x + 1}
                      y={y + 8}
                      width="4"
                      height="36"
                      rx="2"
                      className="fill-accent-line"
                    />
                    <text x={x + 16} y={y + 23} className="fill-text-1 type-label">
                      {catLabel}
                    </text>
                    <text x={x + 16} y={y + 41} className="fill-text-2 type-label-sm">
                      {cat.count} open / {catVal}
                    </text>
                  </g>
                );
              })}

              {/* Right Column: Top Matched Opportunities with Pure Vector Monograms */}
              <text x="692" y="162" className="fill-text-3 type-label">
                Top verified matches
              </text>

              {topMatches.map((match, idx) => {
                const y = 186 + idx * 110;
                const initials = getInitials(match.organization);
                const kind = CATEGORY_KIND[match.category];
                return (
                  <g key={`${match.title}-${idx}`} data-kind={kind}>
                    <rect
                      x="692"
                      y={y}
                      width="444"
                      height="94"
                      rx="10"
                      strokeWidth="1"
                      className="fill-well stroke-frame"
                    />
                    {/* Pure vector monogram badge (no <img> so 100% CORS-taint-safe) */}
                    <rect
                      x="710"
                      y={y + 21}
                      width="48"
                      height="48"
                      rx="8"
                      strokeWidth="1"
                      className="fill-accent-tint stroke-accent-line"
                    />
                    <text
                      x="734"
                      y={y + 51}
                      textAnchor="middle"
                      className="fill-accent-label type-label"
                    >
                      {initials}
                    </text>

                    <text x="774" y={y + 38} className="fill-text-1 type-label">
                      {truncateSvgLabel(match.title, 34)}
                    </text>
                    <text x="774" y={y + 60} className="fill-text-2 type-body-sm">
                      {truncateSvgLabel(match.organization, 26)} / {match.valueDisplay}
                    </text>
                    <text x="774" y={y + 79} className="fill-text-3 type-label-sm">
                      {CATEGORY_LABELS[match.category]} / {match.matchScore}% match
                    </text>
                  </g>
                );
              })}

              {/* Footer attribution */}
              <text x="64" y="577" className="fill-text-2 type-label">
                {shareCard.attributionLine}
              </text>
              <text x="1136" y="577" textAnchor="end" className="fill-text-3 type-label-sm">
                Verified open deadlines, Non-dilutive funding map
              </text>
            </svg>
          </div>
        </DialogBody>

        <DialogFooter className="flex-wrap justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="primary"
              size="sm"
              pending={exportingPng}
              pendingLabel="Exporting PNG..."
              onClick={() => {
                void handleDownloadPng();
              }}
              data-testid="share-card-download-png"
            >
              <Icon icon={Download} size={12} />
              <span>Download PNG</span>
            </Button>

            <Button
              variant="secondary"
              size="sm"
              onClick={handleDownloadSvg}
              data-testid="share-card-download-svg"
            >
              <Icon icon={Download} size={12} />
              <span>Download SVG</span>
            </Button>

            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                void handleCopyPost();
              }}
              data-testid="share-card-copy-post"
            >
              <Icon icon={copiedPost ? Checkmark : Copy} size={12} />
              <span>{copiedPost ? 'Post copied' : 'Copy post for X / LinkedIn'}</span>
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
