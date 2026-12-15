import type { OpportunityCategory } from '../../../shared/types';
import { CATEGORY_LABELS } from '../lib/format';

const CATEGORY_STYLES: Record<OpportunityCategory, string> = {
  grant: 'bg-[#EFF6FF] text-[#1D6FE2]',
  startup_credits: 'bg-[#F0F4FF] text-[#3B5BDB]',
  hackathon: 'bg-[#FEF9E7] text-[#B7791F]',
  fellowship: 'bg-[#F3F4F6] text-[#374151]',
  bounty: 'bg-[#F3F4F6] text-[#374151]',
};

export function CategoryPill({
  category,
  className = '',
}: {
  category: OpportunityCategory;
  className?: string;
}) {
  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11.5px] font-medium leading-[1.4] whitespace-nowrap ${CATEGORY_STYLES[category]} ${className}`}
    >
      {CATEGORY_LABELS[category]}
    </span>
  );
}

export type SemanticPillTone = 'info' | 'verified' | 'amber' | 'neutral' | 'warning';

const TONE_STYLES: Record<SemanticPillTone, string> = {
  info: 'bg-[#EFF6FF] text-[#1D6FE2]',
  verified: 'bg-[#ECFDF3] text-[#15803D]',
  amber: 'bg-[#FEF9E7] text-[#B7791F]',
  neutral: 'bg-[#F3F4F6] text-[#374151]',
  warning: 'bg-[#FEF2F2] text-[#B91C1C]',
};

export function SemanticPill({
  tone,
  children,
  className = '',
}: {
  tone: SemanticPillTone;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11.5px] font-medium leading-[1.4] whitespace-nowrap ${TONE_STYLES[tone]} ${className}`}
    >
      {children}
    </span>
  );
}
