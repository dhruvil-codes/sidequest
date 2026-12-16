import type {
  ApiErrorBody,
  BatchPrepRequestDTO,
  BatchPrepResponseDTO,
  BuilderProfileDTO,
  FeedRefreshResponseDTO,
  MeResponseDTO,
  MonitorCadence,
  MonitorDTO,
  OpportunitiesResponseDTO,
  OpportunityCategory,
  OpportunityDetailDTO,
  OpportunityDetailResponseDTO,
  PreferencesDTO,
  PrepareOAuthResponseDTO,
  PrepBriefMode,
  PrepBriefResponseDTO,
  ResumeUploadResponseDTO,
  ScanStatusDTO,
  SettingsResponseDTO,
  SetupScanRequest,
  SourceKind,
  TelemetryClientEvent,
  UpdateOpportunityRequest,
  UpdateProfileRequest,
  UsageDTO,
  WorkspaceChatRequest,
  WorkspaceChatResponseDTO,
  WorkspaceScanEventDTO,
  WorkspaceScanRequest,
  WorkspaceStateResponseDTO,
} from '../../../shared/types';

export class ApiClientError extends Error {
  readonly status: number;
  readonly code: string;
  readonly needsReconnect: boolean;
  readonly lowCredits: boolean;
  readonly details?: Record<string, unknown>;

  constructor(
    status: number,
    code: string,
    message: string,
    options?: {
      needsReconnect?: boolean;
      lowCredits?: boolean;
      details?: Record<string, unknown>;
    }
  ) {
    super(message);
    this.name = 'ApiClientError';
    this.status = status;
    this.code = code;
    this.needsReconnect = Boolean(options?.needsReconnect);
    this.lowCredits = Boolean(options?.lowCredits);
    this.details = options?.details;
  }
}

async function apiRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body !== undefined && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  headers.set('Accept', 'application/json');

  const response = await fetch(path, {
    ...init,
    credentials: 'include',
    headers,
  });

  let payload: unknown = null;
  const contentType = response.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    try {
      payload = await response.json();
    } catch {
      payload = null;
    }
  }

  if (!response.ok) {
    const errBody = payload as Partial<ApiErrorBody> | null;
    const err = errBody?.error;
    throw new ApiClientError(
      response.status,
      err?.code || 'REQUEST_FAILED',
      err?.message || `Request failed with status ${response.status}.`,
      {
        needsReconnect: err?.needsReconnect,
        lowCredits: err?.lowCredits,
        details: err?.details,
      }
    );
  }

  return payload as T;
}

export function detectSourceKindFromUrl(rawUrl: string): SourceKind {
  const trimmed = rawUrl.trim().toLowerCase();
  if (!trimmed) return 'other';
  const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const host = new URL(withScheme).hostname.replace(/^www\./, '');
    if (host === 'github.com' || host.endsWith('.github.io')) return 'github';
    if (host === 'x.com' || host === 'twitter.com') return 'x';
    if (host === 'linkedin.com' || host.endsWith('.linkedin.com')) return 'linkedin';
    if (/\.(ai|app|cloud|co|io|so)$/.test(host)) return 'startup';
    return 'portfolio';
  } catch {
    return 'other';
  }
}

export const SOURCE_KIND_LABELS: Record<SourceKind, string> = {
  github: 'GitHub',
  x: 'X',
  linkedin: 'LinkedIn',
  portfolio: 'Portfolio',
  startup: 'Startup',
  resume: 'Resume',
  other: 'Link',
};

export function fetchMe(): Promise<MeResponseDTO> {
  return apiRequest<MeResponseDTO>('/api/me');
}

export function prepareContextOAuth(urls: string[]): Promise<PrepareOAuthResponseDTO> {
  return apiRequest<PrepareOAuthResponseDTO>('/auth/context/prepare', {
    method: 'POST',
    body: JSON.stringify({ urls }),
  });
}

export function fetchWorkspaceState(): Promise<WorkspaceStateResponseDTO> {
  return apiRequest<WorkspaceStateResponseDTO>('/api/workspace');
}

export function startWorkspaceScan(
  body: Partial<WorkspaceScanRequest> = {}
): Promise<{ status: string; scanId: string; scan: ScanStatusDTO; state?: WorkspaceStateResponseDTO }> {
  return apiRequest<{
    status: string;
    scanId: string;
    scan: ScanStatusDTO;
    state?: WorkspaceStateResponseDTO;
  }>('/api/workspace/scan', {
    method: 'POST',
    body: JSON.stringify(body),
  });
}

export function sendWorkspaceChat(
  body: WorkspaceChatRequest
): Promise<WorkspaceChatResponseDTO> {
  return apiRequest<WorkspaceChatResponseDTO>('/api/workspace/chat', {
    method: 'POST',
    body: JSON.stringify(body),
  });
}

/**
 * Streams live WorkspaceScanEventDTO events over SSE.
 * Uses GET /api/workspace/scan/stream?autostart=1 for autostart or attach,
 * or POST /api/workspace/scan/stream when passing explicit urls/mode.
 */
export async function streamWorkspaceScan(options: {
  method?: 'GET' | 'POST';
  autostart?: boolean;
  body?: Partial<WorkspaceScanRequest>;
  signal?: AbortSignal;
  onEvent: (event: WorkspaceScanEventDTO) => void;
}): Promise<void> {
  const method = options.method ?? 'GET';
  const url =
    method === 'GET' && options.autostart
      ? '/api/workspace/scan/stream?autostart=1'
      : '/api/workspace/scan/stream';

  const headers = new Headers({ Accept: 'text/event-stream' });
  if (method === 'POST') {
    headers.set('Content-Type', 'application/json');
  }

  const response = await fetch(url, {
    method,
    credentials: 'include',
    headers,
    body: method === 'POST' ? JSON.stringify(options.body ?? {}) : undefined,
    signal: options.signal,
  });

  if (!response.ok) {
    let payload: unknown = null;
    try {
      payload = await response.json();
    } catch {
      payload = null;
    }
    const err = (payload as Partial<ApiErrorBody> | null)?.error;
    throw new ApiClientError(
      response.status,
      err?.code || 'STREAM_FAILED',
      err?.message || `Scan stream failed with status ${response.status}.`,
      {
        needsReconnect: err?.needsReconnect,
        lowCredits: err?.lowCredits,
        details: err?.details,
      }
    );
  }

  const reader = response.body?.getReader();
  if (!reader) return;

  const decoder = new TextDecoder();
  let buffer = '';

  const flushChunk = (rawBlock: string) => {
    const lines = rawBlock.split('\n');
    const dataLines: string[] = [];
    for (const line of lines) {
      if (line.startsWith('data:')) {
        dataLines.push(line.slice(5).trimStart());
      }
    }
    if (dataLines.length === 0) return;
    try {
      const parsed = JSON.parse(dataLines.join('\n')) as WorkspaceScanEventDTO;
      options.onEvent(parsed);
    } catch {
      // Ignore malformed SSE comment/keepalive chunk
    }
  };

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let sepIndex = buffer.indexOf('\n\n');
      while (sepIndex !== -1) {
        const block = buffer.slice(0, sepIndex).replace(/\r/g, '');
        buffer = buffer.slice(sepIndex + 2);
        if (block.trim()) flushChunk(block);
        sepIndex = buffer.indexOf('\n\n');
      }
    }
    if (buffer.trim()) {
      flushChunk(buffer.replace(/\r/g, ''));
    }
  } finally {
    reader.releaseLock();
  }
}

export function startSetupScan(
  body: SetupScanRequest
): Promise<{ status: string; scan: ScanStatusDTO }> {
  return apiRequest<{ status: string; scan: ScanStatusDTO }>('/api/setup/scan', {
    method: 'POST',
    body: JSON.stringify(body),
  });
}

export function fetchSetupScanStatus(): Promise<ScanStatusDTO> {
  return apiRequest<ScanStatusDTO>('/api/setup/scan/status');
}

export function fetchOpportunities(params: {
  tab: 'for_you' | 'saved' | 'applied';
  category?: 'all' | OpportunityCategory;
  sort?: 'best_match' | 'closing_soon';
}): Promise<OpportunitiesResponseDTO> {
  const search = new URLSearchParams();
  search.set('tab', params.tab);
  if (params.category && params.category !== 'all') {
    search.set('category', params.category);
  }
  if (params.sort) {
    search.set('sort', params.sort);
  }
  return apiRequest<OpportunitiesResponseDTO>(`/api/opportunities?${search.toString()}`);
}

export function refreshFeed(): Promise<FeedRefreshResponseDTO> {
  return apiRequest<FeedRefreshResponseDTO>('/api/feed/refresh', {
    method: 'POST',
    body: JSON.stringify({}),
  });
}

export function fetchOpportunityDetail(id: string): Promise<OpportunityDetailResponseDTO> {
  return apiRequest<OpportunityDetailResponseDTO>(`/api/opportunities/${encodeURIComponent(id)}`);
}

export function updateOpportunity(
  id: string,
  body: UpdateOpportunityRequest
): Promise<{ opportunity: OpportunityDetailDTO }> {
  return apiRequest<{ opportunity: OpportunityDetailDTO }>(
    `/api/opportunities/${encodeURIComponent(id)}`,
    {
      method: 'PATCH',
      body: JSON.stringify(body),
    }
  );
}

export function uploadWorkspaceResume(body: {
  fileName: string;
  contentBase64: string;
  extension?: 'pdf' | 'docx';
}): Promise<ResumeUploadResponseDTO> {
  return apiRequest<ResumeUploadResponseDTO>('/api/workspace/resume', {
    method: 'POST',
    body: JSON.stringify(body),
  });
}

export function prepOpportunity(
  id: string,
  options?: { mode?: PrepBriefMode; regenerate?: boolean }
): Promise<PrepBriefResponseDTO> {
  return apiRequest<PrepBriefResponseDTO>(
    `/api/opportunities/${encodeURIComponent(id)}/prep`,
    {
      method: 'POST',
      body: JSON.stringify({
        mode: options?.mode ?? 'fast',
        regenerate: Boolean(options?.regenerate),
      }),
    }
  );
}

export function generatePrepBrief(
  id: string,
  options?: { mode?: PrepBriefMode; regenerate?: boolean }
): Promise<PrepBriefResponseDTO> {
  return prepOpportunity(id, options);
}

export function batchPrepOpportunities(
  body: BatchPrepRequestDTO = {}
): Promise<BatchPrepResponseDTO> {
  return apiRequest<BatchPrepResponseDTO>('/api/opportunities/batch-prep', {
    method: 'POST',
    body: JSON.stringify({
      ...(body.opportunityIds ? { opportunityIds: body.opportunityIds } : {}),
      mode: body.mode ?? 'fast',
    }),
  });
}

export function watchOpportunity(
  id: string,
  body?: { schedule?: MonitorCadence }
): Promise<{ monitor: MonitorDTO; monitors: MonitorDTO[]; alreadyWatching: boolean }> {
  return apiRequest<{ monitor: MonitorDTO; monitors: MonitorDTO[]; alreadyWatching: boolean }>(
    `/api/opportunities/${encodeURIComponent(id)}/watch`,
    {
      method: 'POST',
      body: JSON.stringify({ schedule: body?.schedule ?? 'weekly' }),
    }
  );
}

export function sendTelemetryEvent(eventType: TelemetryClientEvent): void {
  void fetch('/api/telemetry/event', {
    method: 'POST',
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({ eventType }),
  }).catch(() => {
    // Fire-and-forget telemetry never surfaces errors to the user
  });
}

export function fetchSettings(): Promise<SettingsResponseDTO> {
  return apiRequest<SettingsResponseDTO>('/api/settings');
}

export function updateProfileSettings(
  body: UpdateProfileRequest
): Promise<{ profile: BuilderProfileDTO; preferences: PreferencesDTO }> {
  return apiRequest<{ profile: BuilderProfileDTO; preferences: PreferencesDTO }>(
    '/api/settings/profile',
    {
      method: 'PATCH',
      body: JSON.stringify(body),
    }
  );
}

export function rescanProfile(
  profileUrl?: string
): Promise<{ profile: BuilderProfileDTO; usage: UsageDTO }> {
  return apiRequest<{ profile: BuilderProfileDTO; usage: UsageDTO }>(
    '/api/settings/profile/rescan',
    {
      method: 'POST',
      body: JSON.stringify(profileUrl ? { profileUrl } : {}),
    }
  );
}

export function createMonitor(body: {
  url: string;
  label?: string;
  schedule?: MonitorCadence;
  opportunityId?: string;
}): Promise<{ monitor: MonitorDTO; monitors: MonitorDTO[] }> {
  return apiRequest<{ monitor: MonitorDTO; monitors: MonitorDTO[] }>('/api/settings/monitors', {
    method: 'POST',
    body: JSON.stringify(body),
  });
}

export function updateMonitor(
  id: string,
  active: boolean
): Promise<{ monitor: MonitorDTO }> {
  return apiRequest<{ monitor: MonitorDTO }>(
    `/api/settings/monitors/${encodeURIComponent(id)}`,
    {
      method: 'PATCH',
      body: JSON.stringify({ active }),
    }
  );
}

export function deleteMonitor(
  id: string
): Promise<{ ok: boolean; monitors: MonitorDTO[] }> {
  return apiRequest<{ ok: boolean; monitors: MonitorDTO[] }>(
    `/api/settings/monitors/${encodeURIComponent(id)}`,
    {
      method: 'DELETE',
    }
  );
}

export function disconnectAccount(): Promise<{ ok: boolean }> {
  return apiRequest<{ ok: boolean }>('/auth/disconnect', {
    method: 'POST',
    body: JSON.stringify({}),
  });
}
