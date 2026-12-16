import type { ShareCardDTO } from '../../../shared/types';
import { CATEGORY_LABELS, formatCompactUsd } from './format';

const COLOR_PROBE_CANVAS =
  typeof document !== 'undefined' ? document.createElement('canvas') : null;

function resolveCssColorToRgba(rawColor: string): string {
  if (!rawColor || rawColor === 'none' || rawColor === 'transparent') {
    return rawColor || 'none';
  }
  if (!COLOR_PROBE_CANVAS) return rawColor;
  try {
    COLOR_PROBE_CANVAS.width = 1;
    COLOR_PROBE_CANVAS.height = 1;
    const ctx = COLOR_PROBE_CANVAS.getContext('2d');
    if (!ctx) return rawColor;
    ctx.clearRect(0, 0, 1, 1);
    ctx.fillStyle = rawColor;
    ctx.fillRect(0, 0, 1, 1);
    const data = ctx.getImageData(0, 0, 1, 1).data;
    const alpha = Math.round((data[3] / 255) * 1000) / 1000;
    if (alpha >= 0.999) {
      return `rgb(${data[0]}, ${data[1]}, ${data[2]})`;
    }
    return `rgba(${data[0]}, ${data[1]}, ${data[2]}, ${alpha})`;
  } catch {
    return rawColor;
  }
}

/**
 * Serializes the live Quartz-styled Share Card SVG into a standalone SVG string
 * with all computed presentation attributes inlined as universal rgb/rgba values.
 * Zero external <img> tags inside the SVG so <canvas> PNG export is 100% taint-safe.
 */
export function serializeShareCardSvg(svgEl: SVGSVGElement): string {
  const clone = svgEl.cloneNode(true) as SVGSVGElement;
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  clone.setAttribute('width', '1200');
  clone.setAttribute('height', '630');
  clone.setAttribute('viewBox', '0 0 1200 630');

  const origElements = [svgEl, ...Array.from(svgEl.querySelectorAll('*'))];
  const cloneElements = [clone, ...Array.from(clone.querySelectorAll('*'))];

  for (let i = 0; i < origElements.length; i += 1) {
    const orig = origElements[i];
    const target = cloneElements[i];
    if (!orig || !target) continue;

    const cs = window.getComputedStyle(orig);
    const tag = orig.tagName.toLowerCase();

    if (
      tag === 'rect' ||
      tag === 'path' ||
      tag === 'circle' ||
      tag === 'line' ||
      tag === 'polygon' ||
      tag === 'polyline' ||
      tag === 'ellipse'
    ) {
      if (cs.fill && cs.fill !== 'none') {
        target.setAttribute('fill', resolveCssColorToRgba(cs.fill));
      } else if (orig.getAttribute('fill') === 'none' || cs.fill === 'none') {
        target.setAttribute('fill', 'none');
      }
      if (cs.stroke && cs.stroke !== 'none') {
        target.setAttribute('stroke', resolveCssColorToRgba(cs.stroke));
      }
      if (cs.strokeWidth && cs.strokeWidth !== '0px') {
        target.setAttribute('stroke-width', cs.strokeWidth);
      }
      if (cs.opacity && cs.opacity !== '1') {
        target.setAttribute('opacity', cs.opacity);
      }
    } else if (tag === 'text' || tag === 'tspan') {
      if (cs.fill && cs.fill !== 'none') {
        target.setAttribute('fill', resolveCssColorToRgba(cs.fill));
      }
      if (cs.fontFamily) target.setAttribute('font-family', cs.fontFamily);
      if (cs.fontSize) target.setAttribute('font-size', cs.fontSize);
      if (cs.fontWeight) target.setAttribute('font-weight', cs.fontWeight);
      if (cs.letterSpacing && cs.letterSpacing !== 'normal') {
        target.setAttribute('letter-spacing', cs.letterSpacing);
      }
      if (cs.opacity && cs.opacity !== '1') {
        target.setAttribute('opacity', cs.opacity);
      }
    }

    target.removeAttribute('class');
    target.removeAttribute('data-testid');
  }

  return new XMLSerializer().serializeToString(clone);
}

/**
 * Renders the standalone vector SVG onto a 1200x630 canvas and resolves with a PNG Blob.
 */
export async function renderShareCardPngBlob(svgEl: SVGSVGElement): Promise<Blob> {
  const svgMarkup = serializeShareCardSvg(svgEl);
  const svgBlob = new Blob([svgMarkup], { type: 'image/svg+xml;charset=utf-8' });
  const objectUrl = URL.createObjectURL(svgBlob);

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.decoding = 'async';
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error('Could not render Share Card SVG for PNG export.'));
      image.src = objectUrl;
    });

    const canvas = document.createElement('canvas');
    canvas.width = 1200;
    canvas.height = 630;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Canvas 2D context is unavailable.');
    }
    ctx.drawImage(img, 0, 0, 1200, 630);

    const pngBlob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((blob) => {
        if (blob) resolve(blob);
        else reject(new Error('Failed to encode Share Card PNG.'));
      }, 'image/png');
    });
    return pngBlob;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export function triggerBlobDownload(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function buildSharePostTemplate(shareCard: ShareCardDTO): string {
  const valueText = formatCompactUsd(shareCard.totalMatchedValueUsd);
  const topCats = shareCard.categoriesBreakdown
    .slice(0, 3)
    .map((c) => CATEGORY_LABELS[c.category])
    .join(', ');
  const topList = shareCard.topMatches
    .slice(0, 3)
    .map((m) => `- ${m.title} (${m.organization}, ${m.valueDisplay})`)
    .join('\n');
  const origin =
    typeof window !== 'undefined' && window.location.origin
      ? window.location.origin
      : 'https://sidequest.dev';

  return [
    `Just mapped my public repos on Sidequest and found ${shareCard.matchedCount} verified open non-dilutive opportunities worth ${valueText} (${topCats || 'grants, credits, fellowships'}).`,
    '',
    `Readiness score: ${shareCard.readinessScore}/100`,
    ...(topList ? ['', 'Top matches:', topList] : []),
    '',
    `Mapped with Sidequest (Powered by Context.dev): ${origin}`,
  ].join('\n');
}
