import { Icon, Warning } from '@/components/quartz/icon';
import { Button } from '@/components/quartz/ui/button';
import type { UsageDTO } from '../../../shared/types';
import { isSafeExternalHttpsUrl } from '../lib/format';
import { ContextDevLogo } from './ContextDevLogo';

export function CreditPill({
  usage,
  onClick,
}: {
  usage: UsageDTO | null;
  onClick?: () => void;
}) {
  if (!usage) return null;

  const isLow = usage.lowCreditWarning;
  const label = `${usage.creditsRemaining.toLocaleString('en-US')} credits`;

  if (isLow && isSafeExternalHttpsUrl(usage.upgradeUrl)) {
    return (
      <Button
        variant="secondary"
        size="sm"
        nativeButton={false}
        role="link"
        data-testid="credit-pill"
        data-low-credits="true"
        data-status="warn"
        title={`Low Context.dev credits (${usage.creditsRemaining} of ${usage.creditsLimit} left). Top up on Context.dev`}
        render={
          <a href={usage.upgradeUrl} target="_blank" rel="noopener noreferrer" />
        }
      >
        <Icon icon={Warning} size={16} className="text-warn-text" />
        <span className="data text-warn-text">{label}</span>
      </Button>
    );
  }

  return (
    <Button
      variant="secondary"
      size="sm"
      onClick={onClick}
      data-testid="credit-pill"
      data-low-credits="false"
      title={`${usage.creditsRemaining.toLocaleString('en-US')} of ${usage.creditsLimit.toLocaleString('en-US')} Context.dev credits remaining`}
    >
      <ContextDevLogo className="h-3 w-auto context-brand-mark" />
      <span className="data">{label}</span>
    </Button>
  );
}
