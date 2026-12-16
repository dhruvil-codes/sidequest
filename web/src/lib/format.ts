import type {
  ApplicationStatus,
  BuilderStage,
  MonitorCadence,
  OpportunityCategory,
} from '../../../shared/types';

export const CATEGORY_LABELS: Record<OpportunityCategory, string> = {
  grant: 'Grant',
  startup_credits: 'Startup Credits',
  hackathon: 'Hackathon',
  fellowship: 'Fellowship',
  bounty: 'Bounty',
  dev_perks: 'Compute & Dev Perks',
  travel_grant: 'Travel Grants',
};

export const CATEGORY_PLURAL_LABELS: Record<OpportunityCategory, string> = {
  grant: 'Grants',
  startup_credits: 'Startup Credits',
  hackathon: 'Hackathons',
  fellowship: 'Fellowships',
  bounty: 'Bounties',
  dev_perks: 'Compute & Dev Perks',
  travel_grant: 'Travel Grants',
};

export const MONITOR_CADENCE_LABELS: Record<MonitorCadence, string> = {
  every_3_days: 'Every 3 days',
  weekly: 'Weekly',
  daily: 'Daily',
};

export const BUILDER_STAGE_LABELS: Record<BuilderStage, string> = {
  solo_indie: 'Solo Builder',
  early_team: 'Early Startup',
  student_researcher: 'Student',
};

export const APPLICATION_STATUS_LABELS: Record<ApplicationStatus, string> = {
  drafting: 'Drafting',
  submitted: 'Submitted',
  interview: 'Interview',
  won: 'Won',
  archived: 'Archived',
};

export function formatRelativeTime(isoString: string | null | undefined): string {
  if (!isoString) return 'just now';
  const parsed = Date.parse(isoString);
  if (Number.isNaN(parsed)) return 'recently';
  const diffSec = Math.max(0, Math.floor((Date.now() - parsed) / 1000));
  if (diffSec < 45) return 'just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDays = Math.floor(diffHr / 24);
  if (diffDays === 1) return '1d ago';
  return `${diffDays}d ago`;
}

export function formatShortDate(isoString: string | null | undefined): string {
  if (!isoString) return '';
  const dateOnlyMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoString);
  const date = dateOnlyMatch
    ? new Date(Date.UTC(Number(dateOnlyMatch[1]), Number(dateOnlyMatch[2]) - 1, Number(dateOnlyMatch[3])))
    : new Date(isoString);
  if (Number.isNaN(date.getTime())) return isoString;
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  }).format(date);
}

export function formatDeadlineSummary(params: {
  deadlineIso: string | null;
  isRolling: boolean;
  daysLeft: number | null;
}): {
  text: string;
  tone: 'amber' | 'verified' | 'neutral';
} {
  if (params.isRolling || !params.deadlineIso) {
    return { text: 'Rolling, verified open', tone: 'verified' };
  }
  const days = params.daysLeft;
  if (days !== null && days <= 0) {
    return { text: 'Closes today', tone: 'amber' };
  }
  if (days !== null && days === 1) {
    return { text: 'Closes in 1 day', tone: 'amber' };
  }
  if (days !== null && days <= 7) {
    return { text: `Closes in ${days} days`, tone: 'amber' };
  }
  return {
    text: `Closes ${formatShortDate(params.deadlineIso)}`,
    tone: 'neutral',
  };
}

export function formatCompactUsd(amount: number): string {
  if (amount >= 1_000_000) {
    const m = amount / 1_000_000;
    return `$${m % 1 === 0 ? m.toFixed(0) : m.toFixed(1)}M`;
  }
  if (amount >= 1_000) {
    const k = Math.round(amount / 1_000);
    return `$${k}k`;
  }
  return `$${amount.toLocaleString('en-US')}`;
}

export function isSafeExternalHttpsUrl(url: string | null | undefined): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function getInitials(name: string): string {
  const parts = name
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'SQ';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}
