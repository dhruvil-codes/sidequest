import {
  buildUsageDTO,
  type MonitorDTO,
  type UsageDTO,
} from '../../shared/types.js';
import {
  UpstreamUnauthorizedError,
  type TokenManager,
} from '../auth/tokenManager.js';
import type { AppConfig } from '../config.js';
import { AppError } from '../security/middleware.js';
import type {
  AnswersParams,
  AnswersResult,
  BrandRetrieveResult,
  ContextDevClient,
  ScrapeParams,
  ScrapeResult,
  ScrapedOpportunityJson,
  SearchParams,
  SearchResultItem,
} from './client.js';
import { PerUserSemaphore } from './concurrency.js';
import { UsageCache } from './usageCache.js';

export class LiveContextDevClient implements ContextDevClient {
  public readonly semaphore: PerUserSemaphore;
  public readonly usageCache: UsageCache;

  constructor(
    private readonly config: AppConfig,
    private readonly tokenManager: TokenManager,
    options?: {
      fetchImpl?: typeof fetch;
      semaphore?: PerUserSemaphore;
      usageCache?: UsageCache;
    }
  ) {
    this.fetchImpl = options?.fetchImpl ?? fetch;
    this.semaphore = options?.semaphore ?? new PerUserSemaphore(2);
    this.usageCache = options?.usageCache ?? new UsageCache();
  }

  private readonly fetchImpl: typeof fetch;

  private async requestJson<T>(
    uid: string,
    method: 'GET' | 'POST' | 'PATCH' | 'DELETE',
    endpointPath: string,
    body?: Record<string, unknown>
  ): Promise<T> {
    // Hard prohibition checks
    if (endpointPath.includes('/org/browser/profiles')) {
      throw new Error('Prohibited endpoint /v1/org/browser/profiles');
    }
    if (body && 'sharedParams' in body) {
      const sp = body.sharedParams as Record<string, unknown> | undefined;
      if (sp && 'profile' in sp) {
        throw new Error('Prohibited payload field sharedParams.profile');
      }
    }

    return this.semaphore.run(uid, () =>
      this.tokenManager.executeWithToken(uid, async (accessToken) => {
        const url = `${this.config.contextApiBaseUrl}${endpointPath}`;
        const resp = await this.fetchImpl(url, {
          method,
          headers: {
            Authorization: `Bearer ${accessToken}`,
            Accept: 'application/json',
            ...(body ? { 'Content-Type': 'application/json' } : {}),
          },
          ...(body ? { body: JSON.stringify(body) } : {}),
        });

        if (resp.status === 401) {
          throw new UpstreamUnauthorizedError();
        }

        const payload = (await resp.json().catch(() => ({}))) as Record<string, unknown>;
        if (!resp.ok) {
          throw new AppError(
            resp.status >= 400 && resp.status < 500 ? resp.status : 502,
            'CONTEXT_API_ERROR',
            String(
              payload.message ||
                (payload.error as Record<string, unknown> | undefined)?.message ||
                `Context.dev API returned HTTP ${resp.status}`
            )
          );
        }

        return payload as T;
      })
    );
  }

  async scrape(uid: string, params: ScrapeParams): Promise<ScrapeResult> {
    const formats: Record<string, boolean> = {
      markdown: params.markdown ?? true,
      json: params.json ?? true,
    };
    if (params.changes) {
      formats.changes = true;
    }

    const payload: Record<string, unknown> = {
      url: params.url,
      formats,
    };
    if (params.jsonSchema) {
      payload.jsonSchema = params.jsonSchema;
    }
    if (params.streamId) {
      payload.streamId = params.streamId;
    }

    const data = await this.requestJson<Record<string, unknown>>(
      uid,
      'POST',
      '/web/scrape',
      payload
    );

    const inner = (data.data as Record<string, unknown> | undefined) ?? data;
    const markdown = typeof inner.markdown === 'string' ? inner.markdown : '';
    const json = (inner.json as ScrapedOpportunityJson | undefined) ?? {};
    const changesObj = inner.changes as Record<string, unknown> | undefined;

    return {
      url: params.url,
      markdown,
      json,
      ...(changesObj
        ? {
            changes: {
              changed: Boolean(changesObj.changed ?? changesObj.summary),
              summary:
                typeof changesObj.summary === 'string' && changesObj.summary.trim()
                  ? changesObj.summary.trim()
                  : null,
            },
          }
        : {}),
    };
  }

  async search(uid: string, params: SearchParams): Promise<SearchResultItem[]> {
    const payload: Record<string, unknown> = {
      query: params.query,
      limit: params.limit ?? 10,
      highlightsOptions: { enabled: true },
    };
    if (params.freshness) payload.freshness = params.freshness;
    if (params.includeDomains?.length) payload.includeDomains = params.includeDomains;
    if (params.excludeDomains?.length) payload.excludeDomains = params.excludeDomains;

    const data = await this.requestJson<Record<string, unknown>>(
      uid,
      'POST',
      '/web/search',
      payload
    );

    const rawItems =
      (Array.isArray(data.results) ? data.results : null) ??
      (Array.isArray(data.data) ? data.data : null) ??
      [];

    return rawItems
      .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
      .map((item) => ({
        url: String(item.url ?? ''),
        title: String(item.title ?? ''),
        snippet: String(item.snippet ?? item.description ?? item.text ?? ''),
      }))
      .filter((item) => item.url.length > 0);
  }

  async answers(uid: string, params: AnswersParams): Promise<AnswersResult> {
    const payload: Record<string, unknown> = {
      query: params.query,
      mode: params.mode,
    };
    if (params.urls?.length) {
      payload.urls = params.urls;
    }
    if (params.jsonFormat) {
      payload.json_format = params.jsonFormat;
    }

    const data = await this.requestJson<Record<string, unknown>>(
      uid,
      'POST',
      '/web/answers',
      payload
    );

    const inner = (data.data as Record<string, unknown> | undefined) ?? data;
    const answerText = typeof inner.answer === 'string' ? inner.answer : JSON.stringify(inner);
    let structured =
      (inner.structured as Record<string, unknown> | undefined) ??
      (inner.json as Record<string, unknown> | undefined);

    if (!structured && typeof inner.answer === 'string') {
      try {
        structured = JSON.parse(inner.answer) as Record<string, unknown>;
      } catch {
        structured = undefined;
      }
    }

    const sources = Array.isArray(inner.sources)
      ? inner.sources.map((s) =>
          typeof s === 'string' ? s : String((s as Record<string, unknown>)?.url ?? '')
        )
      : undefined;

    return {
      answer: answerText,
      structured,
      sources,
    };
  }

  async brandRetrieve(uid: string, domain: string): Promise<BrandRetrieveResult> {
    const encoded = encodeURIComponent(domain);
    const data = await this.requestJson<Record<string, unknown>>(
      uid,
      'GET',
      `/brand/retrieve?domain=${encoded}`
    );
    const inner = (data.data as Record<string, unknown> | undefined) ?? data;
    const logos = Array.isArray(inner.logos) ? inner.logos : [];
    const firstLogo = logos[0] as Record<string, unknown> | undefined;
    const colors = Array.isArray(inner.colors) ? inner.colors : [];
    const firstColor = colors[0] as Record<string, unknown> | undefined;

    return {
      domain,
      name: typeof inner.name === 'string' && inner.name.trim() ? inner.name.trim() : domain,
      logoUrl:
        typeof inner.logoUrl === 'string'
          ? inner.logoUrl
          : typeof inner.logo === 'string'
            ? inner.logo
            : typeof firstLogo?.url === 'string'
              ? firstLogo.url
              : null,
      accentColor:
        typeof inner.accentColor === 'string'
          ? inner.accentColor
          : typeof firstColor?.hex === 'string'
            ? firstColor.hex
            : '#1D85FF',
    };
  }

  async listMonitors(uid: string): Promise<MonitorDTO[]> {
    const data = await this.requestJson<Record<string, unknown>>(uid, 'GET', '/monitors');
    const items = (Array.isArray(data.monitors) ? data.monitors : Array.isArray(data.data) ? data.data : []) as Array<
      Record<string, unknown>
    >;
    return items.map((m) => ({
      id: String(m.id ?? ''),
      label: String(m.name ?? m.label ?? 'Daily monitor'),
      target: String(m.url ?? m.query ?? m.target ?? ''),
      kind: m.kind === 'custom' ? 'custom' : 'default',
      active: m.active !== false && m.status !== 'paused',
      schedule: 'daily',
      lastRunAt: typeof m.lastRunAt === 'string' ? m.lastRunAt : null,
      changesCount: typeof m.changesCount === 'number' ? m.changesCount : 0,
    }));
  }

  async createMonitor(
    uid: string,
    params: { label: string; target: string; kind: 'default' | 'custom' }
  ): Promise<MonitorDTO> {
    const data = await this.requestJson<Record<string, unknown>>(uid, 'POST', '/monitors', {
      name: params.label,
      url: params.target.startsWith('https://') ? params.target : undefined,
      query: params.target.startsWith('https://') ? undefined : params.target,
      schedule: 'daily',
      metadata: { source: 'sidequest', kind: params.kind },
    });
    const inner = (data.data as Record<string, unknown> | undefined) ?? data;
    return {
      id: String(inner.id ?? `mon_${Date.now()}`),
      label: params.label,
      target: params.target,
      kind: params.kind,
      active: true,
      schedule: 'daily',
      lastRunAt: new Date().toISOString(),
      changesCount: 0,
    };
  }

  async updateMonitor(
    uid: string,
    monitorId: string,
    params: { active: boolean }
  ): Promise<MonitorDTO | null> {
    const data = await this.requestJson<Record<string, unknown>>(
      uid,
      'PATCH',
      `/monitors/${encodeURIComponent(monitorId)}`,
      { active: params.active, status: params.active ? 'active' : 'paused' }
    );
    const inner = (data.data as Record<string, unknown> | undefined) ?? data;
    return {
      id: String(inner.id ?? monitorId),
      label: String(inner.name ?? inner.label ?? 'Monitor'),
      target: String(inner.url ?? inner.query ?? inner.target ?? ''),
      kind: inner.kind === 'custom' ? 'custom' : 'default',
      active: params.active,
      schedule: 'daily',
      lastRunAt: typeof inner.lastRunAt === 'string' ? inner.lastRunAt : null,
      changesCount: typeof inner.changesCount === 'number' ? inner.changesCount : 0,
    };
  }

  async deleteMonitor(uid: string, monitorId: string): Promise<boolean> {
    await this.requestJson<Record<string, unknown>>(
      uid,
      'DELETE',
      `/monitors/${encodeURIComponent(monitorId)}`
    );
    return true;
  }

  async cleanupMonitorsOnDisconnect(accessToken: string, _uid: string): Promise<void> {
    try {
      const listResp = await this.fetchImpl(`${this.config.contextApiBaseUrl}/monitors`, {
        method: 'GET',
        headers: { Authorization: `Bearer ${accessToken}`, Accept: 'application/json' },
      });
      if (!listResp.ok) return;
      const data = (await listResp.json().catch(() => ({}))) as Record<string, unknown>;
      const items = (Array.isArray(data.monitors) ? data.monitors : Array.isArray(data.data) ? data.data : []) as Array<
        Record<string, unknown>
      >;
      for (const item of items) {
        const meta = item.metadata as Record<string, unknown> | undefined;
        if (meta?.source === 'sidequest' && typeof item.id === 'string') {
          await this.fetchImpl(
            `${this.config.contextApiBaseUrl}/monitors/${encodeURIComponent(item.id)}`,
            {
              method: 'DELETE',
              headers: { Authorization: `Bearer ${accessToken}`, Accept: 'application/json' },
            }
          ).catch(() => undefined);
        }
      }
    } catch {
      // Best-effort cleanup during disconnect
    }
  }

  async getUsage(uid: string, options?: { forceRefresh?: boolean }): Promise<UsageDTO> {
    if (!options?.forceRefresh) {
      const cached = this.usageCache.get(uid);
      if (cached) return cached;
    }

    const data = await this.requestJson<Record<string, unknown>>(uid, 'GET', '/org/usage');
    const inner = (data.data as Record<string, unknown> | undefined) ?? data;

    const creditsLimit = Number(inner.creditsLimit ?? inner.credits_limit ?? inner.limit ?? 1000);
    const creditsUsed = Number(inner.creditsUsed ?? inner.credits_used ?? inner.used ?? 0);
    const creditsRemaining =
      inner.creditsRemaining !== undefined || inner.credits_remaining !== undefined
        ? Number(inner.creditsRemaining ?? inner.credits_remaining)
        : Math.max(0, creditsLimit - creditsUsed);

    const usage = buildUsageDTO({
      creditsRemaining,
      creditsLimit,
      creditsUsed,
      planName: String(inner.planName ?? inner.plan_name ?? inner.plan ?? 'Context.dev'),
      cachedAt: new Date().toISOString(),
    });

    this.usageCache.set(uid, usage);
    return usage;
  }

  invalidateUsage(uid: string): void {
    this.usageCache.invalidate(uid);
  }
}
