import { useEffect, useRef } from 'react';
import {
  CONTEXT_BILLING_URL,
  MAX_MONITORS,
  type UsageDTO,
} from '../../../shared/types';
import { Close, Icon, Launch, Renew, Warning } from '@/components/quartz/icon';
import { Badge } from '@/components/quartz/ui/badge';
import { Button } from '@/components/quartz/ui/button';
import { sendTelemetryEvent } from '../lib/api';
import { isSafeExternalHttpsUrl } from '../lib/format';
import { ContextDevLogo } from './ContextDevLogo';

export interface UpgradeContextCardProps {
  reason: 'low_credits' | 'usage_exceeded' | 'monitor_limit';
  usage: UsageDTO | null;
  activeMonitors?: number;
  maxMonitors?: number;
  requiredCredits?: number;
  onRefreshBalance?: () => void;
  onDismiss?: () => void;
}

export function UpgradeContextCard({
  reason,
  usage,
  activeMonitors = 0,
  maxMonitors = MAX_MONITORS,
  requiredCredits,
  onRefreshBalance,
  onDismiss,
}: UpgradeContextCardProps) {
  const reportedRef = useRef<string | null>(null);

  useEffect(() => {
    const key = `${reason}-${usage?.creditsRemaining ?? 'na'}-${activeMonitors}`;
    if (reportedRef.current === key) return;
    reportedRef.current = key;
    sendTelemetryEvent('upgrade_cta_shown');
  }, [reason, usage?.creditsRemaining, activeMonitors]);

  const upgradeHref =
    usage?.upgradeUrl && isSafeExternalHttpsUrl(usage.upgradeUrl)
      ? usage.upgradeUrl
      : CONTEXT_BILLING_URL;

  const remaining = usage?.creditsRemaining ?? 0;
  const planName = usage?.planName ?? 'Free';

  let heading = 'Running low on Context.dev credits';
  let summary = `You have ${remaining.toLocaleString('en-US')} credits remaining on your ${planName} plan.`;

  if (reason === 'usage_exceeded') {
    heading = 'More Context.dev credits needed for this action';
    summary = requiredCredits
      ? `This action needs ${requiredCredits.toLocaleString('en-US')} credits, and your ${planName} plan currently has ${remaining.toLocaleString('en-US')} remaining.`
      : `Your ${planName} plan has ${remaining.toLocaleString('en-US')} credits remaining, which is below the cost of this request.`;
  } else if (reason === 'monitor_limit') {
    heading = `Monitor limit reached (${activeMonitors}/${maxMonitors})`;
    summary = `Your workspace is watching ${activeMonitors} of ${maxMonitors} portals. Pause an existing monitor or upgrade on Context.dev to expand your monitor allowance.`;
  }

  return (
    <section
      className="frame rounded-frame bg-page p-4 sm:p-5 space-y-3"
      data-testid="upgrade-context-card"
      data-reason={reason}
      data-status="warn"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-2.5 min-w-0">
          <Icon icon={Warning} size={16} className="mt-0.5 text-warn-text shrink-0" />
          <div className="space-y-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="type-label text-text-1">{heading}</h3>
              <Badge variant="outline" size="sm">
                <span className="data">
                  {reason === 'monitor_limit'
                    ? `${activeMonitors}/${maxMonitors} monitors`
                    : `${remaining.toLocaleString('en-US')} credits left`}
                </span>
              </Badge>
            </div>
            <p className="type-body-sm text-text-2">{summary}</p>
            <p className="type-body-sm text-text-3">
              Context.dev Developer ($20/mo) includes 10,000 monthly credits, 10x concurrency, and
              100 monitors. Credits refresh automatically when you return to this tab.
            </p>
          </div>
        </div>

        {onDismiss && (
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Dismiss upgrade notice"
            onClick={onDismiss}
          >
            <Icon icon={Close} size={12} />
          </Button>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2 pt-1">
        <Button
          variant="secondary"
          size="sm"
          nativeButton={false}
          role="link"
          className="context-connect-btn gap-1.5"
          data-testid="upgrade-context-link"
          render={
            <a
              href={upgradeHref}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => sendTelemetryEvent('upgrade_cta_clicked')}
            />
          }
        >
          <ContextDevLogo className="h-3 w-auto" />
          <span>Add Credits / Upgrade on Context.dev</span>
          <Icon icon={Launch} size={12} />
        </Button>

        {onRefreshBalance && (
          <Button
            variant="ghost"
            size="sm"
            onClick={onRefreshBalance}
            data-testid="upgrade-refresh-balance"
          >
            <Icon icon={Renew} size={12} />
            <span>Refresh balance</span>
          </Button>
        )}
      </div>
    </section>
  );
}
