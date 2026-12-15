import {
  AlertCircle,
  Check,
  ExternalLink,
  Loader2,
  Plus,
  RefreshCw,
  Trash2,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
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
import { useToast } from '../components/UndoToast';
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
import {
  BUILDER_STAGE_LABELS,
  CATEGORY_PLURAL_LABELS,
  formatRelativeTime,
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
    <div>
      <span className="block text-[13px] font-medium text-[#111315]">{label}</span>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {tags.length === 0 && (
          <span className="text-[12.5px] text-[#9499A3]">None added yet</span>
        )}
        {tags.map((tag) => (
          <span
            key={tag}
            data-testid={`${testIdPrefix}-tag`}
            className="inline-flex items-center gap-1 rounded-full border border-[#EAECEF] bg-[#F7F8FA] px-3 py-1 text-[12.5px] font-medium text-[#374151]"
          >
            <span>{tag}</span>
            <button
              type="button"
              onClick={() => removeTag(tag)}
              aria-label={`Remove ${tag}`}
              className="rounded-full p-0.5 text-[#6B7280] transition-colors hover:bg-[#EAECEF] hover:text-[#111315] cursor-pointer"
            >
              <X className="h-3 w-3" />
            </button>
          </span>
        ))}
      </div>
      <div className="mt-2 flex gap-2">
        <input
          type="text"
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
          className="sq-input flex-1 rounded-[10px] border border-[#EAECEF] bg-white px-3 py-1.5 text-[13px] text-[#111315] placeholder:text-[#9499A3]"
        />
        <button
          type="button"
          onClick={addTag}
          data-testid={`${testIdPrefix}-add-btn`}
          className="inline-flex items-center gap-1 rounded-[10px] border border-[#EAECEF] bg-white px-3 py-1.5 text-[12.5px] font-medium text-[#111315] transition-colors hover:border-[#D5D9E0] hover:bg-[#F7F8FA] cursor-pointer sq-focus"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>Add</span>
        </button>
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
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [settings, setSettings] = useState<SettingsResponseDTO | null>(null);
  const [fetching, setFetching] = useState(true);
  const [pageError, setPageError] = useState<string | null>(null);

  // Editable Profile & Preferences state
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

  // Monitors state
  const [monitors, setMonitors] = useState<MonitorDTO[]>([]);
  const [watchlistUrl, setWatchlistUrl] = useState('');
  const [watchlistLabel, setWatchlistLabel] = useState('');
  const [addingMonitor, setAddingMonitor] = useState(false);
  const [monitorError, setMonitorError] = useState<string | null>(null);

  // Disconnect confirmation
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
      <div className="flex min-h-screen items-center justify-center bg-white">
        <Loader2 className="h-5 w-5 animate-spin text-[#1D85FF]" />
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
      showToast({ message: 'Builder profile updated' });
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
      showToast({ message: 'Preferences saved' });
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
      showToast({ message: 'Profile re-scanned successfully' });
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
      showToast({
        message: nextActive ? `Resumed ${monitor.label}` : `Paused ${monitor.label}`,
      });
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
      showToast({ message: `Removed ${monitor.label}` });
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
      showToast({ message: 'Custom watchlist monitor added' });
    } catch (err) {
      if (err instanceof ApiClientError && err.needsReconnect) {
        markNeedsReconnect();
      }
      setMonitorError(
        err instanceof Error ? err.message : 'Unable to add this watchlist URL.'
      );
    } finally {
      setAddingMonitor(false);
    }
  };

  const handleDisconnect = async () => {
    setDisconnecting(true);
    try {
      await disconnect();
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

  const usagePct = usage
    ? Math.min(100, Math.round((usage.creditsUsed / Math.max(1, usage.creditsLimit)) * 100))
    : 0;

  return (
    <div className="min-h-screen bg-white text-[#111315]">
      <AppNavbar showTabs={Boolean(account?.onboarded)} />

      <main className="mx-auto max-w-[720px] px-4 py-8 sm:px-6 sm:py-10">
        <div>
          <h1 className="text-2xl font-medium leading-[1.15] tracking-[-0.03em] text-[#111315] sm:text-[32px]">
            Workspace settings,{' '}
            <span className="text-[#9499A3]">profile, monitors &amp; credits</span>
          </h1>
          <p className="mt-2 text-[14px] text-[#6B7280]">
            Fine-tune what Sidequest watches for and manage your Context.dev connection.
          </p>
        </div>

        {pageError && (
          <div
            role="alert"
            className="mt-6 flex items-start gap-2.5 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-[13px] text-[#B91C1C]"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{pageError}</span>
          </div>
        )}

        {fetching && !settings ? (
          <div className="mt-6 space-y-5">
            {[0, 1, 2].map((i) => (
              <div
                key={i}
                className="h-[220px] animate-pulse rounded-2xl border border-[#EAECEF] bg-[#F7F8FA]"
              />
            ))}
          </div>
        ) : (
          <div className="mt-7 space-y-6">
            {/* Card 1: Builder Profile & Preferences */}
            <section className="rounded-2xl border border-[#EAECEF] bg-white p-6">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-[17px] font-semibold tracking-[-0.015em] text-[#111315]">
                    Builder profile
                  </h2>
                  <p className="mt-0.5 text-[13px] text-[#6B7280]">
                    Edit your parsed stack and discovery preferences anytime.
                  </p>
                </div>
                {settings?.profile?.scannedAt && (
                  <span className="text-[12px] text-[#9499A3] tabular-nums">
                    Scanned {formatRelativeTime(settings.profile.scannedAt)}
                  </span>
                )}
              </div>

              {/* Profile URL + Re-scan */}
              <div className="mt-5">
                <label
                  htmlFor="settings-profile-url"
                  className="block text-[13px] font-medium text-[#111315]"
                >
                  Public profile URL
                </label>
                <div className="mt-2 flex flex-col gap-2 sm:flex-row">
                  <input
                    id="settings-profile-url"
                    type="text"
                    value={profileUrl}
                    onChange={(e) => setProfileUrl(e.target.value)}
                    placeholder="https://github.com/yourhandle"
                    className="sq-input flex-1 rounded-[10px] border border-[#EAECEF] bg-white px-3.5 py-2 text-[13.5px] text-[#111315] placeholder:text-[#9499A3]"
                  />
                  <button
                    type="button"
                    onClick={() => void handleRescanProfile()}
                    disabled={rescanning || Boolean(account?.needsReconnect)}
                    data-testid="rescan-profile-btn"
                    className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-[10px] border border-[#EAECEF] bg-white px-4 py-2 text-[13px] font-medium text-[#111315] transition-colors hover:border-[#D5D9E0] hover:bg-[#F7F8FA] disabled:cursor-not-allowed disabled:opacity-55 cursor-pointer sq-focus"
                  >
                    <RefreshCw
                      className={`h-3.5 w-3.5 ${rescanning ? 'animate-spin text-[#1D85FF]' : 'text-[#6B7280]'}`}
                    />
                    <span>{rescanning ? 'Re-scanning...' : 'Re-scan profile'}</span>
                  </button>
                </div>
              </div>

              {profileError && (
                <p role="alert" className="mt-3 text-[12.5px] font-medium text-[#B91C1C]">
                  {profileError}
                </p>
              )}

              {/* Removable / addable tags */}
              <div className="mt-5 space-y-4 border-t border-[#F1F3F5] pt-5">
                <TagEditor
                  label="Skills"
                  tags={skills}
                  placeholder="Add a skill (e.g. Rust, WebGL)"
                  testIdPrefix="skills"
                  onChange={handleSkillsChange}
                />
                <TagEditor
                  label="Domains"
                  tags={domains}
                  placeholder="Add a domain (e.g. DevTools, Climate)"
                  testIdPrefix="domains"
                  onChange={handleDomainsChange}
                />
                <TagEditor
                  label="Top Projects"
                  tags={projects}
                  placeholder="Add a project or repo name"
                  testIdPrefix="projects"
                  onChange={handleProjectsChange}
                />
              </div>

              {/* Editable Preferences Form */}
              <form
                onSubmit={handleSavePreferences}
                className="mt-6 space-y-5 border-t border-[#F1F3F5] pt-5"
              >
                <div>
                  <span className="block text-[13px] font-medium text-[#111315]">
                    Opportunity types
                  </span>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {OPPORTUNITY_CATEGORIES.map((category) => {
                      const selected = opportunityTypes.includes(category);
                      return (
                        <button
                          key={category}
                          type="button"
                          onClick={() => toggleCategory(category)}
                          aria-pressed={selected}
                          className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[12.5px] font-medium transition-colors cursor-pointer sq-focus ${
                            selected
                              ? 'border-[#1D85FF]/30 bg-[#EFF6FF] text-[#1D6FE2]'
                              : 'border-[#EAECEF] bg-white text-[#6B7280] hover:border-[#D5D9E0] hover:text-[#111315]'
                          }`}
                        >
                          {selected && <Check className="h-3 w-3" />}
                          <span>{CATEGORY_PLURAL_LABELS[category]}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <span className="block text-[13px] font-medium text-[#111315]">
                      Builder stage
                    </span>
                    <div className="mt-2 grid grid-cols-3 rounded-[10px] border border-[#EAECEF] bg-[#F5F6F8] p-1">
                      {BUILDER_STAGES.map((stage) => {
                        const active = builderStage === stage;
                        return (
                          <button
                            key={stage}
                            type="button"
                            onClick={() => setBuilderStage(stage)}
                            className={`rounded-[7px] px-1.5 py-1.5 text-[12px] font-medium transition-all cursor-pointer sq-focus ${
                              active
                                ? 'bg-white text-[#111315] shadow-[0_1px_2px_rgba(15,23,42,0.08)]'
                                : 'text-[#6B7280] hover:text-[#111315]'
                            }`}
                          >
                            {BUILDER_STAGE_LABELS[stage]}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="settings-region"
                      className="block text-[13px] font-medium text-[#111315]"
                    >
                      Region / Eligibility
                    </label>
                    <select
                      id="settings-region"
                      value={region}
                      onChange={(e) => setRegion(e.target.value)}
                      className="sq-input mt-2 w-full rounded-[10px] border border-[#EAECEF] bg-white px-3 py-2 text-[13.5px] text-[#111315]"
                    >
                      {REGIONS.map((item) => (
                        <option key={item} value={item}>
                          {item}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={savingPrefs}
                    data-testid="save-preferences-btn"
                    className="inline-flex items-center gap-2 rounded-[10px] bg-[#141517] px-4 py-2 text-[13px] font-medium text-white transition-colors hover:bg-[#23262B] disabled:opacity-55 cursor-pointer sq-focus"
                  >
                    {savingPrefs && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                    <span>Save preferences</span>
                  </button>
                </div>
              </form>
            </section>

            {/* Card 2: Daily Discovery Monitors */}
            <section className="rounded-2xl border border-[#EAECEF] bg-white p-6">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-[17px] font-semibold tracking-[-0.015em] text-[#111315]">
                    Daily discovery monitors
                  </h2>
                  <p className="mt-0.5 text-[13px] text-[#6B7280]">
                    Automated morning checks for new open calls and deadline changes.
                  </p>
                </div>
                <span className="rounded-full bg-[#F7F8FA] px-3 py-1 text-[12px] font-medium text-[#374151] tabular-nums">
                  {monitors.length} of {maxMonitors} monitors
                </span>
              </div>

              <ul className="mt-5 divide-y divide-[#F1F3F5] rounded-xl border border-[#EAECEF]" data-testid="monitors-list">
                {monitors.length === 0 ? (
                  <li className="px-4 py-6 text-center text-[13px] text-[#6B7280]">
                    No active monitors yet. Add a custom portal below or run setup.
                  </li>
                ) : (
                  monitors.map((monitor) => (
                    <li
                      key={monitor.id}
                      data-testid="monitor-item"
                      className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span
                            className={`h-2 w-2 shrink-0 rounded-full ${
                              monitor.active ? 'bg-[#15803D]' : 'bg-[#D5D9E0]'
                            }`}
                            aria-hidden="true"
                          />
                          <p className="truncate text-[13.5px] font-medium text-[#111315]">
                            {monitor.label}
                          </p>
                          <span
                            className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
                              monitor.active
                                ? 'bg-[#ECFDF3] text-[#15803D]'
                                : 'bg-[#F3F4F6] text-[#6B7280]'
                            }`}
                          >
                            {monitor.active ? 'Active' : 'Paused'}
                          </span>
                        </div>
                        <p className="mt-0.5 truncate text-[12px] text-[#6B7280] tabular-nums">
                          Daily schedule · Last run {formatRelativeTime(monitor.lastRunAt)} ·{' '}
                          {monitor.target}
                        </p>
                      </div>

                      <div className="flex shrink-0 items-center gap-2">
                        <button
                          type="button"
                          role="switch"
                          aria-checked={monitor.active}
                          aria-label={`Toggle ${monitor.label}`}
                          onClick={() => void handleToggleMonitor(monitor)}
                          className={`relative inline-flex h-6 w-10 shrink-0 items-center rounded-full transition-colors cursor-pointer sq-focus ${
                            monitor.active ? 'bg-[#1D85FF]' : 'bg-[#D5D9E0]'
                          }`}
                        >
                          <span
                            className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-xs transition-transform ${
                              monitor.active ? 'translate-x-5' : 'translate-x-1'
                            }`}
                          />
                        </button>

                        {monitor.kind === 'custom' && (
                          <button
                            type="button"
                            onClick={() => void handleDeleteMonitor(monitor)}
                            aria-label={`Delete ${monitor.label}`}
                            className="rounded-lg border border-[#EAECEF] p-1.5 text-[#6B7280] transition-colors hover:border-[#FECACA] hover:bg-[#FEF2F2] hover:text-[#B91C1C] cursor-pointer sq-focus"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </li>
                  ))
                )}
              </ul>

              {/* Add Custom Watchlist URL Form */}
              <form
                onSubmit={handleAddMonitor}
                className="mt-5 rounded-xl border border-[#EAECEF] bg-[#F7F8FA] p-4"
                noValidate
              >
                <p className="text-[13px] font-medium text-[#111315]">Add custom watchlist URL</p>
                <p className="mt-0.5 text-[12px] text-[#6B7280]">
                  Monitor any public grant portal, accelerator page, or hackathon board daily.
                </p>

                <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-[1.5fr_1fr_auto]">
                  <input
                    type="url"
                    value={watchlistUrl}
                    onChange={(e) => {
                      setWatchlistUrl(e.target.value);
                      if (monitorError) setMonitorError(null);
                    }}
                    disabled={atMonitorLimit || Boolean(account?.needsReconnect)}
                    placeholder="https://grants.example.org/open"
                    aria-label="Custom watchlist URL"
                    data-testid="watchlist-url-input"
                    className="sq-input rounded-[10px] border border-[#EAECEF] bg-white px-3 py-2 text-[13px] text-[#111315] placeholder:text-[#9499A3] disabled:opacity-60"
                  />
                  <input
                    type="text"
                    value={watchlistLabel}
                    onChange={(e) => setWatchlistLabel(e.target.value)}
                    disabled={atMonitorLimit || Boolean(account?.needsReconnect)}
                    placeholder="Label (optional)"
                    aria-label="Custom watchlist label"
                    className="sq-input rounded-[10px] border border-[#EAECEF] bg-white px-3 py-2 text-[13px] text-[#111315] placeholder:text-[#9499A3] disabled:opacity-60"
                  />
                  <button
                    type="submit"
                    disabled={addingMonitor || atMonitorLimit || Boolean(account?.needsReconnect)}
                    data-testid="add-monitor-btn"
                    className="inline-flex items-center justify-center gap-1.5 rounded-[10px] bg-[#141517] px-4 py-2 text-[13px] font-medium text-white transition-colors hover:bg-[#23262B] disabled:cursor-not-allowed disabled:opacity-55 cursor-pointer sq-focus whitespace-nowrap"
                  >
                    {addingMonitor ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Plus className="h-3.5 w-3.5" />
                    )}
                    <span>Add monitor</span>
                  </button>
                </div>

                {atMonitorLimit && (
                  <p className="mt-2 text-[12px] text-[#6B7280] tabular-nums">
                    Monitor limit reached ({maxMonitors} of {maxMonitors}). Remove a custom monitor
                    to add another.
                  </p>
                )}

                {monitorError && (
                  <p
                    role="alert"
                    data-testid="monitor-error"
                    className="mt-2.5 flex items-center gap-1.5 text-[12.5px] font-medium text-[#B91C1C]"
                  >
                    <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                    <span>{monitorError}</span>
                  </p>
                )}
              </form>
            </section>

            {/* Card 3: Context.dev Account & Credits */}
            <section className="rounded-2xl border border-[#EAECEF] bg-white p-6">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-[17px] font-semibold tracking-[-0.015em] text-[#111315]">
                    Context.dev account &amp; credits
                  </h2>
                  <p className="mt-1 text-[13.5px] text-[#374151]">
                    {account?.userName || 'Connected Builder'}
                    {account?.userEmail ? ` (${account.userEmail})` : ''}
                  </p>
                  <p className="text-[12.5px] text-[#6B7280]">
                    Workspace: {account?.orgName || 'Context.dev Workspace'}
                  </p>
                </div>
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[12px] font-medium ${
                    account?.needsReconnect
                      ? 'bg-[#FEF9E7] text-[#B7791F]'
                      : 'bg-[#ECFDF3] text-[#15803D]'
                  }`}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      account?.needsReconnect ? 'bg-[#B7791F]' : 'bg-[#15803D]'
                    }`}
                  />
                  <span>{account?.needsReconnect ? 'Needs reconnect' : 'Connected'}</span>
                </span>
              </div>

              {/* Live credit usage progress bar */}
              {usage && (
                <div className="mt-5 rounded-xl border border-[#EAECEF] bg-[#F7F8FA] p-4">
                  <div className="flex flex-wrap items-baseline justify-between gap-2 tabular-nums">
                    <p className="text-[14px] font-semibold text-[#111315]">
                      {usage.creditsRemaining.toLocaleString('en-US')} credits remaining
                    </p>
                    <p className="text-[12.5px] text-[#6B7280]">
                      {usage.creditsUsed.toLocaleString('en-US')} of{' '}
                      {usage.creditsLimit.toLocaleString('en-US')} credits used this billing cycle
                    </p>
                  </div>

                  <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-[#EAECEF]">
                    <div
                      className={`h-full rounded-full transition-all ${
                        usage.lowCreditWarning ? 'bg-[#D97706]' : 'bg-[#1D85FF]'
                      }`}
                      style={{ width: `${usagePct}%` }}
                    />
                  </div>

                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[12.5px]">
                    <span className="text-[#6B7280]">Plan: {usage.planName}</span>
                    <a
                      href={usage.upgradeUrl || CONTEXT_BILLING_URL}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-medium text-[#111315] transition-colors hover:text-[#1D85FF]"
                    >
                      <span>Manage plan &amp; credits on Context.dev</span>
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  </div>
                </div>
              )}

              {/* Danger Zone: Disconnect */}
              <div className="mt-6 flex flex-wrap items-center justify-between gap-4 border-t border-[#F1F3F5] pt-5">
                <div>
                  <p className="text-[13.5px] font-medium text-[#111315]">Disconnect Context.dev</p>
                  <p className="text-[12.5px] text-[#6B7280]">
                    Revokes OAuth tokens, removes monitors, and clears your Sidequest workspace.
                  </p>
                </div>

                {!confirmDisconnect ? (
                  <button
                    type="button"
                    onClick={() => setConfirmDisconnect(true)}
                    data-testid="disconnect-btn"
                    className="rounded-[10px] border border-[#FECACA] bg-[#FEF2F2] px-4 py-2 text-[13px] font-medium text-[#B91C1C] transition-colors hover:bg-[#FEE2E2] cursor-pointer sq-focus"
                  >
                    Disconnect Context.dev
                  </button>
                ) : (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setConfirmDisconnect(false)}
                      disabled={disconnecting}
                      className="rounded-[10px] border border-[#EAECEF] bg-white px-3.5 py-2 text-[13px] font-medium text-[#374151] hover:border-[#D5D9E0] cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDisconnect()}
                      disabled={disconnecting}
                      data-testid="confirm-disconnect-btn"
                      className="inline-flex items-center gap-1.5 rounded-[10px] bg-[#B91C1C] px-4 py-2 text-[13px] font-medium text-white transition-colors hover:bg-[#991B1B] disabled:opacity-55 cursor-pointer sq-focus"
                    >
                      {disconnecting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                      <span>Confirm disconnect</span>
                    </button>
                  </div>
                )}
              </div>
            </section>
          </div>
        )}
      </main>
    </div>
  );
}
