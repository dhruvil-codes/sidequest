import type {
  ApiErrorBody,
  BuilderProfileDTO,
  FeedRefreshResponseDTO,
  MeResponseDTO,
  MonitorDTO,
  OpportunitiesResponseDTO,
  OpportunityCategory,
  OpportunityDetailDTO,
  OpportunityDetailResponseDTO,
  PreferencesDTO,
  PrepBriefResponseDTO,
  ScanStatusDTO,
  SettingsResponseDTO,
  SetupScanRequest,
  UpdateOpportunityRequest,
  UpdateProfileRequest,
  UsageDTO,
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

export function fetchMe(): Promise<MeResponseDTO> {
  return apiRequest<MeResponseDTO>('/api/me');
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

export function generatePrepBrief(
  id: string,
  options?: { regenerate?: boolean }
): Promise<PrepBriefResponseDTO> {
  return apiRequest<PrepBriefResponseDTO>(
    `/api/opportunities/${encodeURIComponent(id)}/prep`,
    {
      method: 'POST',
      body: JSON.stringify({ regenerate: Boolean(options?.regenerate) }),
    }
  );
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
