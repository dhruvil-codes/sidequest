import { useState, type FormEvent } from 'react';
import {
  MONITOR_CADENCES,
  type AccountSummaryDTO,
  type BuilderProfileDTO,
  type MonitorCadence,
  type MonitorDTO,
  type UsageDTO,
} from '../../../shared/types';
import {
  Add,
  Icon,
  Launch,
  Logout,
  Renew,
  TrashCan,
} from '@/components/quartz/icon';
import { Alert, AlertDescription, AlertTitle } from '@/components/quartz/ui/alert';
import { Badge } from '@/components/quartz/ui/badge';
import { Button } from '@/components/quartz/ui/button';
import {
  Dialog,
  DialogAction,
  DialogBody,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/quartz/ui/dialog';
import { Input } from '@/components/quartz/ui/input';
import { Progress } from '@/components/quartz/ui/progress';
import { NativeSelect, NativeSelectOption } from '@/components/quartz/ui/select';
import { Switch } from '@/components/quartz/ui/switch';
import {
  ApiClientError,
  createMonitor,
  deleteMonitor,
  SOURCE_KIND_LABELS,
  updateMonitor,
} from '../lib/api';
import {
  formatRelativeTime,
  isSafeExternalHttpsUrl,
  MONITOR_CADENCE_LABELS,
} from '../lib/format';
import { ContextDevLogo } from './ContextDevLogo';
import { UpgradeContextCard } from './UpgradeContextCard';

export interface MonitorsAccountDrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  account: AccountSummaryDTO | null;
  profile: BuilderProfileDTO | null;
  monitors: MonitorDTO[];
  maxMonitors: number;
  usage: UsageDTO | null;
  scanning: boolean;
  onMonitorsChange: (next: MonitorDTO[]) => void;
  onRescanAll: () => void;
  onRefreshBalance?: () => void;
  onDisconnect: () => Promise<void>;
}

export function MonitorsAccountDrawer({
  open,
  onOpenChange,
  account,
  profile,
  monitors,
  maxMonitors,
  usage,
  scanning,
  onMonitorsChange,
  onRescanAll,
  onRefreshBalance,
  onDisconnect,
}: MonitorsAccountDrawerProps) {
  const [monitorUrl, setMonitorUrl] = useState('');
  const [monitorLabel, setMonitorLabel] = useState('');
  const [monitorSchedule, setMonitorSchedule] = useState<MonitorCadence>('every_3_days');
  const [addingMonitor, setAddingMonitor] = useState(false);
  const [monitorError, setMonitorError] = useState<string | null>(null);
  const [hitMonitorLimit, setHitMonitorLimit] = useState(false);
  const [pendingMonitorId, setPendingMonitorId] = useState<string | null>(null);
  const [confirmDisconnectOpen, setConfirmDisconnectOpen] = useState(false);

  const handleAddMonitor = async (event: FormEvent) => {
    event.preventDefault();
    setMonitorError(null);
    setHitMonitorLimit(false);
    const trimmedUrl = monitorUrl.trim();
    if (!trimmedUrl) {
      setMonitorError('Enter a public https:// program or grants page URL to watch.');
      return;
    }
    setAddingMonitor(true);
    try {
      const res = await createMonitor({
        url: trimmedUrl,
        label: monitorLabel.trim() || undefined,
        schedule: monitorSchedule,
      });
      onMonitorsChange(res.monitors);
      setMonitorUrl('');
      setMonitorLabel('');
    } catch (err) {
      if (err instanceof ApiClientError) {
        if (err.status === 409 || err.code === 'MONITOR_LIMIT_REACHED') {
          setHitMonitorLimit(true);
        } else {
          setMonitorError(err.message);
        }
      } else {
        setMonitorError('Could not add that monitor URL. Use a public https:// page.');
      }
    } finally {
      setAddingMonitor(false);
    }
  };

  const handleToggleMonitor = async (monitor: MonitorDTO, active: boolean) => {
    setMonitorError(null);
    setPendingMonitorId(monitor.id);
    try {
      const res = await updateMonitor(monitor.id, active);
      onMonitorsChange(monitors.map((m) => (m.id === monitor.id ? res.monitor : m)));
    } catch (err) {
      setMonitorError(
        err instanceof ApiClientError ? err.message : 'Could not update monitor state.'
      );
    } finally {
      setPendingMonitorId(null);
    }
  };

  const handleDeleteMonitor = async (monitor: MonitorDTO) => {
    setMonitorError(null);
    setHitMonitorLimit(false);
    setPendingMonitorId(monitor.id);
    try {
      const res = await deleteMonitor(monitor.id);
      onMonitorsChange(res.monitors);
    } catch (err) {
      setMonitorError(
        err instanceof ApiClientError ? err.message : 'Could not delete monitor.'
      );
    } finally {
      setPendingMonitorId(null);
    }
  };

  const sources = profile?.sources ?? [];
  const atMonitorLimit = monitors.length >= maxMonitors || hitMonitorLimit;

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent
          className="sq-drawer-panel"
          data-testid="monitors-account-drawer"
        >
          <DialogHeader>
            <DialogTitle>Monitors &amp; Account</DialogTitle>
            <DialogDescription>
              Manage connected profile links, Context.dev discovery monitors, and credit usage.
            </DialogDescription>
          </DialogHeader>

          <DialogBody className="space-y-6">
            {/* 1. Connected Profile Sources */}
            <section className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="type-label text-text-1">Connected profile sources</h3>
                <Button
                  variant="secondary"
                  size="sm"
                  pending={scanning}
                  pendingLabel="Scanning..."
                  onClick={() => {
                    onOpenChange(false);
                    onRescanAll();
                  }}
                  data-testid="drawer-rescan-button"
                >
                  <Icon icon={Renew} size={12} />
                  <span>Re-scan</span>
                </Button>
              </div>

              {sources.length === 0 ? (
                <p className="type-body-sm text-text-2">
                  No profile sources scanned yet. Paste a GitHub, X, LinkedIn, or portfolio URL in
                  the workspace prompt bar.
                </p>
              ) : (
                <div className="divide-y divide-hair border-y border-hair">
                  {sources.map((src) => (
                    <div
                      key={src.url}
                      className="flex items-center justify-between gap-3 py-2.5"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <Badge variant="outline" size="sm">
                            {SOURCE_KIND_LABELS[src.kind]}
                          </Badge>
                          <span className="type-label text-text-1 truncate">{src.handle}</span>
                        </div>
                        <p className="type-body-sm text-text-3 truncate mt-0.5">{src.url}</p>
                      </div>
                      <span className="type-label-sm text-text-3 shrink-0 data">
                        {src.signalCount} signals
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* 2. Discovery & Portal Monitors */}
            <section className="space-y-3 border-t border-hair pt-5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="type-label text-text-1">Context.dev monitors</h3>
                <span className="type-label-sm text-text-2 data" data-testid="monitors-meter-count">
                  {monitors.length} / {maxMonitors} monitors
                </span>
              </div>

              <Progress
                mode="meter"
                value={monitors.length}
                max={Math.max(1, maxMonitors)}
                warnAt={0.85}
                aria-label={`${monitors.length} of ${maxMonitors} monitors used`}
              />

              {monitorError && (
                <Alert status="fail" size="sm" data-testid="monitor-error-alert">
                  <AlertTitle>Monitor error</AlertTitle>
                  <AlertDescription>{monitorError}</AlertDescription>
                </Alert>
              )}

              {atMonitorLimit && (
                <UpgradeContextCard
                  reason="monitor_limit"
                  usage={usage}
                  activeMonitors={monitors.length}
                  maxMonitors={maxMonitors}
                  onRefreshBalance={onRefreshBalance}
                />
              )}

              <div className="divide-y divide-hair border-y border-hair">
                {monitors.map((monitor) => (
                  <div
                    key={monitor.id}
                    className="flex items-center justify-between gap-3 py-2.5"
                    data-testid={`monitor-row-${monitor.id}`}
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="type-label text-text-1 truncate">{monitor.label}</span>
                        <Badge variant="outline" size="sm">
                          {MONITOR_CADENCE_LABELS[monitor.schedule] ?? monitor.schedule}
                        </Badge>
                      </div>
                      <div className="type-body-sm text-text-3 truncate mt-0.5">
                        {monitor.target}
                        {monitor.lastRunAt ? ` (${formatRelativeTime(monitor.lastRunAt)})` : ''}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <Switch
                        size="sm"
                        checked={monitor.active}
                        pending={pendingMonitorId === monitor.id}
                        onCheckedChange={(checked) => {
                          void handleToggleMonitor(monitor, checked);
                        }}
                        aria-label={`Toggle monitor ${monitor.label}`}
                      />
                      {monitor.kind === 'custom' && (
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          aria-label={`Delete monitor ${monitor.label}`}
                          disabled={pendingMonitorId === monitor.id}
                          onClick={() => {
                            void handleDeleteMonitor(monitor);
                          }}
                        >
                          <Icon icon={TrashCan} size={12} />
                        </Button>
                      )}
                    </div>
                  </div>
                ))}
              </div>

              {monitors.length < maxMonitors && (
                <form
                  onSubmit={(e) => {
                    void handleAddMonitor(e);
                  }}
                  className="space-y-2 pt-1"
                  noValidate
                >
                  <label htmlFor="custom-monitor-url" className="type-label-sm text-text-2 block">
                    Add custom watchlist URL
                  </label>
                  <Input
                    id="custom-monitor-url"
                    data-testid="custom-monitor-url-input"
                    size="sm"
                    type="url"
                    value={monitorUrl}
                    onValueChange={(val) => {
                      setMonitorUrl(val);
                      if (monitorError) setMonitorError(null);
                    }}
                    placeholder="https://grants.example.org/open-calls"
                    aria-invalid={Boolean(monitorError) || undefined}
                  />
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="flex-1 min-w-32">
                      <label htmlFor="custom-monitor-label" className="sr-only">
                        Optional monitor label
                      </label>
                      <Input
                        id="custom-monitor-label"
                        size="sm"
                        value={monitorLabel}
                        onValueChange={setMonitorLabel}
                        placeholder="Label (optional)"
                      />
                    </div>
                    <NativeSelect
                      id="custom-monitor-schedule"
                      data-testid="monitor-cadence-select"
                      size="sm"
                      aria-label="Monitor check cadence"
                      value={monitorSchedule}
                      onChange={(e) => setMonitorSchedule(e.target.value as MonitorCadence)}
                    >
                      {MONITOR_CADENCES.map((cadence) => (
                        <NativeSelectOption key={cadence} value={cadence}>
                          {MONITOR_CADENCE_LABELS[cadence]}
                        </NativeSelectOption>
                      ))}
                    </NativeSelect>
                    <Button
                      type="submit"
                      variant="secondary"
                      size="sm"
                      pending={addingMonitor}
                      pendingLabel="Adding..."
                      data-testid="add-monitor-button"
                    >
                      <Icon icon={Add} size={12} />
                      <span>Add monitor</span>
                    </Button>
                  </div>
                </form>
              )}
            </section>

            {/* 3. Context.dev Credits */}
            {usage && (
              <section className="space-y-3 border-t border-hair pt-5">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-2 type-label text-text-1">
                    <ContextDevLogo className="h-3.5 w-auto context-brand-mark" />
                    <span>Context.dev credits</span>
                  </span>
                  <span className="type-label-sm text-text-2 data">
                    {usage.creditsRemaining.toLocaleString('en-US')} /{' '}
                    {usage.creditsLimit.toLocaleString('en-US')} left
                  </span>
                </div>

                <Progress
                  mode="meter"
                  value={usage.creditsUsed}
                  max={Math.max(1, usage.creditsLimit)}
                  warnAt={0.8}
                  aria-label="Context.dev credit usage"
                />

                <div className="flex items-center justify-between gap-2 type-body-sm text-text-3">
                  <span>Plan: {usage.planName}</span>
                  {isSafeExternalHttpsUrl(usage.upgradeUrl) && (
                    <Button
                      variant="link"
                      size="sm"
                      nativeButton={false}
                      role="link"
                      render={
                        <a href={usage.upgradeUrl} target="_blank" rel="noopener noreferrer" />
                      }
                    >
                      <Icon icon={Launch} size={12} />
                      <span>Context.dev billing</span>
                    </Button>
                  )}
                </div>
              </section>
            )}

            {/* 4. Connected Account & Disconnect */}
            {account && (
              <section className="space-y-3 border-t border-hair pt-5">
                <div className="space-y-0.5">
                  <h3 className="type-label text-text-1">{account.userName}</h3>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 type-body-sm text-text-2">
                    <span>{account.userEmail}</span>
                    <span className="text-text-3">{account.orgName}</span>
                  </div>
                </div>

                <Button
                  variant="destructive"
                  size="sm"
                  onClick={() => setConfirmDisconnectOpen(true)}
                  data-testid="drawer-disconnect-button"
                >
                  <Icon icon={Logout} size={12} />
                  <span>Disconnect Context.dev</span>
                </Button>
              </section>
            )}
          </DialogBody>
        </DialogContent>
      </Dialog>

      {/* Disconnect Confirmation AlertDialog */}
      <Dialog
        role="alertdialog"
        open={confirmDisconnectOpen}
        onOpenChange={setConfirmDisconnectOpen}
      >
        <DialogContent size="sm" data-testid="disconnect-confirm-dialog">
          <DialogHeader>
            <DialogTitle>Disconnect Context.dev?</DialogTitle>
            <DialogDescription>
              This signs you out of Sidequest and pauses Context.dev discovery monitors. You can
              reconnect anytime.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter defaultAction="dismiss">
            <DialogClose render={<Button variant="secondary" size="sm" />}>
              Cancel
            </DialogClose>
            <DialogAction
              variant="destructive"
              size="sm"
              onAction={async () => {
                await onDisconnect();
                setConfirmDisconnectOpen(false);
                onOpenChange(false);
              }}
              data-testid="confirm-disconnect-action"
            >
              Disconnect
            </DialogAction>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
