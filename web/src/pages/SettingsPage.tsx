import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { Add, Icon, Launch, Renew, TrashCan } from '@/components/quartz/icon';
import { Alert, AlertDescription } from '@/components/quartz/ui/alert';
import { Button } from '@/components/quartz/ui/button';
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardMeta,
  CardTitle,
} from '@/components/quartz/ui/card';
import { Chip, ChipGroup } from '@/components/quartz/ui/chip';
import {
  DataList,
  DataListItem,
  DataListLabel,
  DataListValue,
} from '@/components/quartz/ui/data-list';
import {
  Dialog,
  DialogAction,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/quartz/ui/dialog';
import { Field, FieldLabel, Form } from '@/components/quartz/ui/field';
import { Input } from '@/components/quartz/ui/input';
import { Progress } from '@/components/quartz/ui/progress';
import {
  SegmentedControl,
  SegmentedControlItem,
} from '@/components/quartz/ui/segmented-control';
import { NativeSelect, NativeSelectOption } from '@/components/quartz/ui/select';
import { Skeleton } from '@/components/quartz/ui/skeleton';
import { Status } from '@/components/quartz/ui/status';
import { Switch } from '@/components/quartz/ui/switch';
import { toast } from '@/components/quartz/ui/toast';
import {
  BUILDER_STAGES,
  CONTEXT_BILLING_URL,
  MAX_MONITORS,
  OPPORTUNITY_CATEGORIES,
  REGIONS,
  type BuilderStage,
  type MonitorDTO,
  type OpportunityCategory,
  type SettingsResponseDTO,
} from '../../../shared/types';
import { AppNavbar } from '../components/AppNavbar';
import { useSession } from '../context/SessionContext';
import {
  ApiClientError,
  createMonitor,
  deleteMonitor,
  fetchSettings,
  rescanProfile,
  updateMonitor,
  updateProfileSettings,
} from '../lib/api';
import { CATEGORY_KIND } from '../lib/categoryKind';
import {
  BUILDER_STAGE_LABELS,
  CATEGORY_PLURAL_LABELS,
  formatRelativeTime,
  isSafeExternalHttpsUrl,
} from '../lib/format';

interface TagEditorProps {
  label: string;
  tags: string[];
  placeholder: string;
  testIdPrefix: string;
  onChange: (next: string[]) => void;
}

function TagEditor({ label, tags, placeholder, testIdPrefix, onChange }: TagEditorProps) {
  const [draft, setDraft] = useState('');

  const addTag = () => {
    const clean = draft.trim();
    if (!clean) return;
    if (tags.some((t) => t.toLowerCase() === clean.toLowerCase())) {
      setDraft('');
      return;
    }
    onChange([...tags, clean]);
    setDraft('');
  };

  const removeTag = (target: string) => {
    onChange(tags.filter((t) => t !== target));
  };

  return (
    <div className="space-y-2">
      <span className="block type-label text-text-1">{label}</span>
      <ChipGroup>
        {tags.length === 0 && (
          <span className="type-body-sm text-text-3">None added yet</span>
        )}
        {tags.map((tag) => (
          <Chip
            key={tag}
            onRemove={() => removeTag(tag)}
            data-testid={`${testIdPrefix}-tag`}
          >
            {tag}
          </Chip>
        ))}
      </ChipGroup>
      <div className="flex gap-2">
        <Input
          type="text"
          size="sm"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              addTag();
            }
          }}
          placeholder={placeholder}
          aria-label={`Add ${label.toLowerCase()}`}
          data-testid={`${testIdPrefix}-input`}
          className="flex-1"
        />
        <Button
          type="button"
          variant="secondary"
          size="sm"
          onClick={addTag}
          data-testid={`${testIdPrefix}-add-btn`}
        >
          <Icon icon={Add} size={16} />
          <span>Add</span>
        </Button>
      </div>
    </div>
  );
}

export function SettingsPage() {
  const {
    loading: sessionLoading,
    authenticated,
    account: sessionAccount,
    usage: sessionUsage,
    setUsage,
    markNeedsReconnect,
    disconnect,
  } = useSession();
  const navigate = useNavigate();

  const [settings, setSettings] = useState<SettingsResponseDTO | null>(null);
  const [fetching, setFetching] = useState(true);
  const [pageError, setPageError] = useState<string | null>(null);

  const [profileUrl, setProfileUrl] = useState('');
  const [skills, setSkills] = useState<string[]>([]);
  const [domains, setDomains] = useState<string[]>([]);
  const [projects, setProjects] = useState<string[]>([]);
  const [opportunityTypes, setOpportunityTypes] = useState<OpportunityCategory[]>([
    ...OPPORTUNITY_CATEGORIES,
  ]);
  const [builderStage, setBuilderStage] = useState<BuilderStage>('solo_indie');
  const [region, setRegion] = useState<string>(REGIONS[0]);
  const [savingPrefs, setSavingPrefs] = useState(false);
  const [rescanning, setRescanning] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);

  const [monitors, setMonitors] = useState<MonitorDTO[]>([]);
  const [watchlistUrl, setWatchlistUrl] = useState('');
  const [watchlistLabel, setWatchlistLabel] = useState('');
  const [addingMonitor, setAddingMonitor] = useState(false);
  const [monitorError, setMonitorError] = useState<string | null>(null);

  const [confirmDisconnect, setConfirmDisconnect] = useState(false);
  const [disconnecting, setDisconnecting] = useState(false);

  const loadSettings = useCallback(async () => {
    setFetching(true);
    setPageError(null);
    try {
      const res = await fetchSettings();
      setSettings(res);
      setProfileUrl(res.profile?.profileUrl ?? '');
      setSkills(res.profile?.skills ?? []);
      setDomains(res.profile?.domains ?? []);
      setProjects(res.profile?.projects ?? []);
      setOpportunityTypes(
        res.preferences.opportunityTypes.length > 0
          ? res.preferences.opportunityTypes
          : [...OPPORTUNITY_CATEGORIES]
      );
      setBuilderStage(res.preferences.builderStage);
      setRegion(res.preferences.region || REGIONS[0]);
      setMonitors(res.monitors);
      if (res.usage) {
        setUsage(res.usage);
      }
    } catch (err) {
      if (err instanceof ApiClientError && err.needsReconnect) {
        markNeedsReconnect();
      }
      setPageError(err instanceof Error ? err.message : 'Unable to load settings.');
    } finally {
      setFetching(false);
    }
  }, [setUsage, markNeedsReconnect]);

  useEffect(() => {
    if (!authenticated) return;
    void loadSettings();
  }, [authenticated, loadSettings]);

  if (sessionLoading) {
    return (
      <div className="flex min-h-dvh items-center justify-center">
        <Status status="running">Loading settings</Status>
      </div>
    );
  }

  if (!authenticated) {
    return <Navigate to="/" replace />;
  }

  const persistTags = async (patch: {
    skills?: string[];
    domains?: string[];
    projects?: string[];
  }) => {
    setProfileError(null);
    try {
      const res = await updateProfileSettings(patch);
      setSettings((prev) =>
        prev ? { ...prev, profile: res.profile, preferences: res.preferences } : prev
      );
      toast.success('Builder profile updated');
    } catch (err) {
      setProfileError(err instanceof Error ? err.message : 'Could not save profile tags.');
    }
  };

  const handleSkillsChange = (next: string[]) => {
    setSkills(next);
    void persistTags({ skills: next });
  };

  const handleDomainsChange = (next: string[]) => {
    setDomains(next);
    void persistTags({ domains: next });
  };

  const handleProjectsChange = (next: string[]) => {
    setProjects(next);
    void persistTags({ projects: next });
  };

  const toggleCategory = (cat: OpportunityCategory) => {
    setOpportunityTypes((prev) => {
      if (prev.includes(cat)) {
        if (prev.length === 1) return prev;
        return prev.filter((c) => c !== cat);
      }
      return [...prev, cat];
    });
  };

  const handleSavePreferences = async (e: FormEvent) => {
    e.preventDefault();
    setSavingPrefs(true);
    setProfileError(null);
    try {
      const res = await updateProfileSettings({
        skills,
        domains,
        projects,
        opportunityTypes,
        builderStage,
        region,
      });
      setSettings((prev) =>
        prev ? { ...prev, profile: res.profile, preferences: res.preferences } : prev
      );
      toast.success('Preferences saved');
    } catch (err) {
      setProfileError(err instanceof Error ? err.message : 'Could not save preferences.');
    } finally {
      setSavingPrefs(false);
    }
  };

  const handleRescanProfile = async () => {
    if (rescanning) return;
    setRescanning(true);
    setProfileError(null);
    try {
      const res = await rescanProfile(profileUrl.trim() || undefined);
      setProfileUrl(res.profile.profileUrl);
      setSkills(res.profile.skills);
      setDomains(res.profile.domains);
      setProjects(res.profile.projects);
      setUsage(res.usage);
      setSettings((prev) => (prev ? { ...prev, profile: res.profile, usage: res.usage } : prev));
      toast.success('Profile re-scanned successfully');
    } catch (err) {
      if (err instanceof ApiClientError && err.needsReconnect) {
        markNeedsReconnect();
      }
      setProfileError(err instanceof Error ? err.message : 'Unable to re-scan profile.');
    } finally {
      setRescanning(false);
    }
  };

  const handleToggleMonitor = async (monitor: MonitorDTO) => {
    const nextActive = !monitor.active;
    setMonitors((prev) =>
      prev.map((m) => (m.id === monitor.id ? { ...m, active: nextActive } : m))
    );
    setMonitorError(null);
    try {
      const res = await updateMonitor(monitor.id, nextActive);
      setMonitors((prev) => prev.map((m) => (m.id === monitor.id ? res.monitor : m)));
      toast(nextActive ? `Resumed ${monitor.label}` : `Paused ${monitor.label}`);
    } catch (err) {
      setMonitors((prev) =>
        prev.map((m) => (m.id === monitor.id ? { ...m, active: monitor.active } : m))
      );
      setMonitorError(err instanceof Error ? err.message : 'Could not update monitor.');
    }
  };

  const handleDeleteMonitor = async (monitor: MonitorDTO) => {
    setMonitorError(null);
    try {
      const res = await deleteMonitor(monitor.id);
      setMonitors(res.monitors);
      toast(`Removed ${monitor.label}`);
    } catch (err) {
      setMonitorError(err instanceof Error ? err.message : 'Could not delete monitor.');
    }
  };

  const handleAddMonitor = async (e: FormEvent) => {
    e.preventDefault();
    setMonitorError(null);
    const trimmedUrl = watchlistUrl.trim();
    if (!trimmedUrl) {
      setMonitorError('Enter a public https:// URL to monitor.');
      return;
    }

    setAddingMonitor(true);
    try {
      const res = await createMonitor({
        url: trimmedUrl,
        label: watchlistLabel.trim() || undefined,
      });
      setMonitors(res.monitors);
      setWatchlistUrl('');
      setWatchlistLabel('');
      toast.success('Custom watchlist monitor added');
    } catch (err) {
      if (err instanceof ApiClientError && err.needsReconnect) {
        markNeedsReconnect();
      }
      setMonitorError(err instanceof Error ? err.message : 'Unable to add this watchlist URL.');
    } finally {
      setAddingMonitor(false);
    }
  };

  const handleDisconnect = async () => {
    setDisconnecting(true);
    try {
      await disconnect();
      setConfirmDisconnect(false);
      navigate('/', { replace: true });
    } catch (err) {
      setDisconnecting(false);
      setPageError(err instanceof Error ? err.message : 'Could not disconnect account.');
    }
  };

  const usage = settings?.usage ?? sessionUsage;
  const account = settings?.account ?? sessionAccount;
  const maxMonitors = settings?.maxMonitors ?? MAX_MONITORS;
  const atMonitorLimit = monitors.length >= maxMonitors;
  const billingHref =
    usage && isSafeExternalHttpsUrl(usage.upgradeUrl) ? usage.upgradeUrl : CONTEXT_BILLING_URL;

  return (
    <div className="min-h-dvh text-text-1">
      <AppNavbar showTabs={Boolean(account?.onboarded)} />

      <main className="mx-auto max-w-3xl space-y-6 px-(--gutter-sm) py-8 sm:px-(--gutter) sm:py-10">
        <div>
          <h1 className="type-heading-lg text-text-1">
            Workspace settings,{' '}
            <span className="text-text-3">profile, monitors &amp; credits</span>
          </h1>
          <p className="mt-1.5 type-body text-text-2">
            Fine-tune what Sidequest watches for and manage your Context.dev connection.
          </p>
        </div>

        {pageError && (
          <Alert status="fail">
            <AlertDescription>{pageError}</AlertDescription>
          </Alert>
        )}

        {fetching && !settings ? (
          <div className="space-y-5">
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} className="h-56 w-full" />
            ))}
          </div>
        ) : (
          <div className="space-y-6">
            {/* Card 1: Builder Profile & Preferences */}
            <Card>
              <CardHeader>
                <CardTitle>
                  <h2 className="type-heading-xs text-text-1">Builder profile</h2>
                </CardTitle>
                <CardDescription>
                  Edit your parsed stack and discovery preferences anytime.
                </CardDescription>
                {settings?.profile?.scannedAt && (
                  <CardMeta>Scanned {formatRelativeTime(settings.profile.scannedAt)}</CardMeta>
                )}
              </CardHeader>

              <CardContent className="gap-6">
                {profileError && (
                  <Alert status="fail" size="sm">
                    <AlertDescription>{profileError}</AlertDescription>
                  </Alert>
                )}

                <Field>
                  <FieldLabel htmlFor="settings-profile-url">Public profile URL</FieldLabel>
                  <div className="flex flex-col gap-2 sm:flex-row">
                    <Input
                      id="settings-profile-url"
                      type="text"
                      value={profileUrl}
                      onChange={(e) => setProfileUrl(e.target.value)}
                      placeholder="https://github.com/yourhandle"
                      className="flex-1"
                    />
                    <Button
                      type="button"
                      variant="secondary"
                      pending={rescanning}
                      pendingLabel="Scanning"
                      disabled={Boolean(account?.needsReconnect)}
                      onClick={handleRescanProfile}
                      data-testid="rescan-profile-btn"
                    >
                      <Icon icon={Renew} size={16} />
                      <span>Re-scan profile</span>
                    </Button>
                  </div>
                </Field>

                <div className="space-y-5 border-t border-hair pt-5">
                  <TagEditor
                    label="Skills"
                    tags={skills}
                    placeholder="Add a skill (e.g. Rust, Zig, PyTorch)"
                    testIdPrefix="skills"
                    onChange={handleSkillsChange}
                  />
                  <TagEditor
                    label="Domains"
                    tags={domains}
                    placeholder="Add a domain (e.g. Developer Tools, Robotics)"
                    testIdPrefix="domains"
                    onChange={handleDomainsChange}
                  />
                  <TagEditor
                    label="Top projects"
                    tags={projects}
                    placeholder="Add a project or repo name"
                    testIdPrefix="projects"
                    onChange={handleProjectsChange}
                  />
                </div>

                <Form
                  onSubmit={handleSavePreferences}
                  pending={savingPrefs}
                  className="border-t border-hair pt-5"
                >
                  <div className="space-y-2">
                    <span className="block type-label text-text-1">Opportunity types</span>
                    <ChipGroup role="group" aria-label="Preferred opportunity types">
                      {OPPORTUNITY_CATEGORIES.map((category) => (
                        <Chip
                          key={category}
                          kind={CATEGORY_KIND[category]}
                          pressed={opportunityTypes.includes(category)}
                          onPressedChange={() => toggleCategory(category)}
                        >
                          {CATEGORY_PLURAL_LABELS[category]}
                        </Chip>
                      ))}
                    </ChipGroup>
                  </div>

                  <div className="space-y-2">
                    <span className="block type-label text-text-1">Builder stage</span>
                    <SegmentedControl
                      size="sm"
                      value={builderStage}
                      onValueChange={(value) => setBuilderStage(value as BuilderStage)}
                      aria-label="Builder stage"
                      className="sm:flex sm:w-full sm:*:flex-1"
                    >
                      {BUILDER_STAGES.map((stage) => (
                        <SegmentedControlItem key={stage} value={stage}>
                          {BUILDER_STAGE_LABELS[stage]}
                        </SegmentedControlItem>
                      ))}
                    </SegmentedControl>
                  </div>

                  <Field>
                    <FieldLabel htmlFor="settings-region">Region / eligibility</FieldLabel>
                    <NativeSelect
                      id="settings-region"
                      value={region}
                      onChange={(e) => setRegion(e.target.value)}
                      className="w-full"
                    >
                      {REGIONS.map((item) => (
                        <NativeSelectOption key={item} value={item}>
                          {item}
                        </NativeSelectOption>
                      ))}
                    </NativeSelect>
                  </Field>

                  <div className="flex justify-end">
                    <Button
                      type="submit"
                      variant="primary"
                      pending={savingPrefs}
                      pendingLabel="Saving"
                      data-testid="save-preferences-btn"
                    >
                      Save preferences
                    </Button>
                  </div>
                </Form>
              </CardContent>
            </Card>

            {/* Card 2: Daily Discovery Monitors */}
            <Card>
              <CardHeader>
                <CardTitle>
                  <h2 className="type-heading-xs text-text-1">Daily discovery monitors</h2>
                </CardTitle>
                <CardDescription>
                  Automated morning checks for new open calls and deadline changes.
                </CardDescription>
                <CardMeta>
                  {monitors.length} of {maxMonitors} monitors
                </CardMeta>
              </CardHeader>

              <CardContent className="gap-0 p-0">
                <ul data-testid="monitors-list">
                  {monitors.length === 0 ? (
                    <li className="px-4 py-6 type-body-sm text-text-2">
                      No active monitors yet. Add a custom portal below or run setup.
                    </li>
                  ) : (
                    monitors.map((monitor) => (
                      <li
                        key={monitor.id}
                        data-testid="monitor-item"
                        className="rule-row flex flex-wrap items-center justify-between gap-3 px-4 py-3.5"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2.5">
                            <p className="truncate type-label text-text-1">{monitor.label}</p>
                            <Status status={monitor.active ? 'ok' : 'idle'}>
                              {monitor.active ? 'Active' : 'Paused'}
                            </Status>
                          </div>
                          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 type-body-sm text-text-2 data">
                            <span>Daily schedule</span>
                            <span>Last run {formatRelativeTime(monitor.lastRunAt)}</span>
                            <code className="truncate type-code-sm text-text-3">
                              {monitor.target}
                            </code>
                          </div>
                        </div>

                        <div className="flex shrink-0 items-center gap-2">
                          <Switch
                            checked={monitor.active}
                            aria-label={`Toggle ${monitor.label}`}
                            onCheckedChange={() => void handleToggleMonitor(monitor)}
                          />
                          {monitor.kind === 'custom' && (
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon-sm"
                              aria-label={`Delete ${monitor.label}`}
                              onClick={() => void handleDeleteMonitor(monitor)}
                            >
                              <Icon icon={TrashCan} size={16} />
                            </Button>
                          )}
                        </div>
                      </li>
                    ))
                  )}
                </ul>

                <Form
                  onSubmit={handleAddMonitor}
                  pending={addingMonitor}
                  noValidate
                  className="rule-top gap-3 px-4 py-4"
                >
                  <div>
                    <p className="type-label text-text-1">Add custom watchlist URL</p>
                    <p className="mt-0.5 type-body-sm text-text-2">
                      Monitor any public grant portal, accelerator page, or hackathon board daily.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1.5fr_1fr_auto]">
                    <Input
                      type="url"
                      size="sm"
                      value={watchlistUrl}
                      onChange={(e) => {
                        setWatchlistUrl(e.target.value);
                        if (monitorError) setMonitorError(null);
                      }}
                      disabled={atMonitorLimit || Boolean(account?.needsReconnect)}
                      placeholder="https://grants.example.org/open"
                      aria-label="Custom watchlist URL"
                      data-testid="watchlist-url-input"
                    />
                    <Input
                      type="text"
                      size="sm"
                      value={watchlistLabel}
                      onChange={(e) => setWatchlistLabel(e.target.value)}
                      disabled={atMonitorLimit || Boolean(account?.needsReconnect)}
                      placeholder="Label (optional)"
                      aria-label="Custom watchlist label"
                    />
                    <Button
                      type="submit"
                      variant="secondary"
                      size="sm"
                      pending={addingMonitor}
                      disabled={atMonitorLimit || Boolean(account?.needsReconnect)}
                      data-testid="add-monitor-btn"
                    >
                      <Icon icon={Add} size={16} />
                      <span>Add monitor</span>
                    </Button>
                  </div>

                  {atMonitorLimit && (
                    <p className="type-body-sm text-text-2 data">
                      Monitor limit reached ({maxMonitors} of {maxMonitors}). Remove a custom
                      monitor to add another.
                    </p>
                  )}

                  {monitorError && (
                    <Alert status="fail" size="sm" data-testid="monitor-error">
                      <AlertDescription>{monitorError}</AlertDescription>
                    </Alert>
                  )}
                </Form>
              </CardContent>
            </Card>

            {/* Card 3: Context.dev Account & Credits */}
            <Card>
              <CardHeader>
                <CardTitle>
                  <h2 className="type-heading-xs text-text-1">Context.dev account &amp; credits</h2>
                </CardTitle>
                <CardAction>
                  <Status status={account?.needsReconnect ? 'warn' : 'ok'}>
                    {account?.needsReconnect ? 'Needs reconnect' : 'Connected'}
                  </Status>
                </CardAction>
              </CardHeader>

              <CardContent className="gap-5">
                <DataList orientation="horizontal" size="sm">
                  <DataListItem>
                    <DataListLabel>Account</DataListLabel>
                    <DataListValue>
                      {account?.userName || 'Connected Builder'}
                      {account?.userEmail ? ` (${account.userEmail})` : ''}
                    </DataListValue>
                  </DataListItem>
                  <DataListItem>
                    <DataListLabel>Workspace</DataListLabel>
                    <DataListValue>{account?.orgName || 'Context.dev Workspace'}</DataListValue>
                  </DataListItem>
                </DataList>

                {usage && (
                  <div className="space-y-3 border-y border-hair py-4">
                    <div className="flex flex-wrap items-baseline justify-between gap-2 data">
                      <p className="type-label text-text-1">
                        {usage.creditsRemaining.toLocaleString('en-US')} credits remaining
                      </p>
                      <p className="type-body-sm text-text-2">
                        {usage.creditsUsed.toLocaleString('en-US')} of{' '}
                        {usage.creditsLimit.toLocaleString('en-US')} credits used this billing cycle
                      </p>
                    </div>

                    <Progress
                      mode="meter"
                      value={usage.creditsUsed}
                      max={usage.creditsLimit}
                      warnAt={0.85}
                      failAt={1}
                      aria-label="Monthly credit usage"
                    />

                    <div className="flex flex-wrap items-center justify-between gap-2 type-body-sm">
                      <span className="text-text-2">Plan: {usage.planName}</span>
                      <a
                        href={billingHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 type-label text-text-1 underline underline-offset-4"
                      >
                        <span>Manage plan &amp; credits on Context.dev</span>
                        <Icon icon={Launch} size={12} />
                      </a>
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <p className="type-label text-text-1">Disconnect Context.dev</p>
                    <p className="mt-0.5 type-body-sm text-text-2">
                      Revokes OAuth tokens, removes monitors, and clears your Sidequest workspace.
                    </p>
                  </div>

                  <Button
                    type="button"
                    variant="destructive"
                    data-testid="disconnect-btn"
                    onClick={() => setConfirmDisconnect(true)}
                  >
                    Disconnect Context.dev
                  </Button>
                </div>
              </CardContent>
            </Card>
          </div>
        )}
      </main>

      <Dialog
        role="alertdialog"
        open={confirmDisconnect}
        onOpenChange={setConfirmDisconnect}
      >
        <DialogContent size="sm">
          <DialogHeader>
            <DialogTitle>Disconnect Context.dev?</DialogTitle>
            <DialogDescription>
              Revokes OAuth tokens, removes monitors, and clears your Sidequest workspace.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <DialogClose render={<Button variant="secondary" />}>Cancel</DialogClose>
            <DialogAction
              variant="destructive"
              pending={disconnecting}
              pendingLabel="Disconnecting"
              data-testid="confirm-disconnect-btn"
              onAction={handleDisconnect}
            >
              Confirm disconnect
            </DialogAction>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
