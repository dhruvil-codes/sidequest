import { AlertTriangle, Sparkles } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { UsageDTO } from '../../../shared/types';

export function CreditPill({ usage }: { usage: UsageDTO | null }) {
  if (!usage) return null;

  const isLow = usage.lowCreditWarning;
  const label = `${usage.creditsRemaining.toLocaleString('en-US')} credits left`;

  if (isLow) {
    return (
      <a
        href={usage.upgradeUrl}
        target="_blank"
        rel="noopener noreferrer"
        title={`Low credits (${usage.creditsRemaining} of ${usage.creditsLimit} left). Upgrade on Context.dev`}
        data-testid="credit-pill"
        data-low-credits="true"
        className="inline-flex items-center gap-1.5 rounded-full border border-[#F3DC9B] bg-[#FEF9E7] px-3 py-1 text-[12px] font-medium text-[#B7791F] tabular-nums transition-colors hover:bg-[#FDF2CE] sq-focus whitespace-nowrap"
      >
        <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
        <span>{label}</span>
      </a>
    );
  }

  return (
    <Link
      to="/settings"
      title={`${usage.creditsRemaining.toLocaleString('en-US')} of ${usage.creditsLimit.toLocaleString('en-US')} Context.dev credits remaining`}
      data-testid="credit-pill"
      data-low-credits="false"
      className="inline-flex items-center gap-1.5 rounded-full border border-[#EAECEF] bg-[#F7F8FA] px-3 py-1 text-[12px] font-medium text-[#374151] tabular-nums transition-colors hover:border-[#D5D9E0] hover:text-[#111315] sq-focus whitespace-nowrap"
    >
      <Sparkles className="h-3.5 w-3.5 shrink-0 text-[#1D85FF]" />
      <span>{label}</span>
    </Link>
  );
}
