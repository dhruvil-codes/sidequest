import {
  buildUsageDTO,
  type MonitorCadence,
  type MonitorDTO,
  type UsageDTO,
} from '../../shared/types.js';
import {
  UpstreamUnauthorizedError,
  type TokenManager,
} from '../auth/tokenManager.js';
import type { AppConfig } from '../config.js';
import { AppError, LowCreditsError } from '../security/middleware.js';
import type {
  AnswersParams,
  AnswersResult,
  BrandRetrieveResult,
  ContextDevClient,
  CreateMonitorParams,
  ParseFileParams,
  ParseFileResult,
  ScrapeMetadata,
  ScrapeParams,
  ScrapeResult,
  ScrapedOpportunityJson,
  SearchParams,
  SearchResultItem,
} from './client.js';
import { PerUserSemaphore } from './concurrency.js';
import { UsageCache } from './usageCache.js';

export function cadenceToDays(cadence: MonitorCadence): number {
  switch (cadence) {
    case 'daily':
      return 1;
    case 'weekly':
      return 7;
    case 'every_3_days':
    default:
      return 3;
  }
}

export function daysToCadence(frequency: unknown): MonitorCadence {
  const num = Number(frequency);
  if (num === 1) return 'daily';
  if (num >= 7) return 'weekly';
  return 'every_3_days';
}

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
    body?: Record<string, unknown>,
    options?: { allowBrandNotFound?: boolean }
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
          const errorObj = payload.error as Record<string, unknown> | undefined;
          const errCode = String(errorObj?.code ?? payload.code ?? '');

          if (
            options?.allowBrandNotFound &&
            resp.status === 400 &&
            (errCode === 'NOT_FOUND' ||
              String(payload.message ?? errorObj?.message ?? '')
                .toUpperCase()
                .includes('NOT_FOUND'))
          ) {
            return { __brandNotFound: true } as T;
          }

          if (resp.status === 402 || errCode === 'USAGE_EXCEEDED') {
            this.usageCache.invalidate(uid);
            throw new LowCreditsError(0, 1);
          }

          throw new AppError(
            resp.status >= 400 && resp.status < 500 ? resp.status : 502,
            'CONTEXT_API_ERROR',
            String(
              payload.message ||
                errorObj?.message ||
                `Context.dev API returned HTTP ${resp.status}`
            )
          );
        }

        return payload as T;
      })
    );
  }

  /**
   * Fix #2: POST /v1/web/scrape with v1 OpenAPI schema (`markdown`, `metadata`,
   * `json` + `jsonParams.schema`, `changes` + `changesParams.diff`) and nested response extraction.
   */
  async scrape(uid: string, params: ScrapeParams): Promise<ScrapeResult> {
    const payload: Record<string, unknown> = {
      url: params.url,
      markdown: params.markdown ?? true,
      metadata: true,
    };

    if (params.json || params.jsonSchema) {
      payload.json = true;
      if (params.jsonSchema) {
        payload.jsonParams = { schema: params.jsonSchema };
      }
    }

    if (params.changes) {
      payload.changes = true;
      payload.changesParams = { diff: true };
    }

    const data = await this.requestJson<Record<string, unknown>>(
      uid,
      'POST',
      '/web/scrape',
      payload
    );

    const inner = (data.data as Record<string, unknown> | undefined) ?? data;

    const rawMarkdown = inner.markdown ?? data.markdown;
    const markdown =
      typeof rawMarkdown === 'string'
        ? rawMarkdown
        : typeof (rawMarkdown as Record<string, unknown> | undefined)?.data === 'string'
          ? String((rawMarkdown as Record<string, unknown>).data)
          : '';

    const rawJson = inner.json ?? data.json;
    let json: ScrapedOpportunityJson = {};
    if (rawJson && typeof rawJson === 'object') {
      const jsonObj = rawJson as Record<string, unknown>;
      json =
        jsonObj.data && typeof jsonObj.data === 'object'
          ? (jsonObj.data as ScrapedOpportunityJson)
          : (jsonObj as ScrapedOpportunityJson);
    }

    const rawMetadata = inner.metadata ?? data.metadata;
    const metadata: ScrapeMetadata | undefined =
      rawMetadata && typeof rawMetadata === 'object'
        ? ((rawMetadata as Record<string, unknown>).data &&
          typeof (rawMetadata as Record<string, unknown>).data === 'object'
            ? ((rawMetadata as Record<string, unknown>).data as ScrapeMetadata)
            : (rawMetadata as ScrapeMetadata))
        : undefined;

    const rawChanges = inner.changes ?? data.changes;
    const changesObj =
      rawChanges && typeof rawChanges === 'object'
        ? ((rawChanges as Record<string, unknown>).data &&
          typeof (rawChanges as Record<string, unknown>).data === 'object'
            ? ((rawChanges as Record<string, unknown>).data as Record<string, unknown>)
            : (rawChanges as Record<string, unknown>))
        : undefined;

    return {
      url: params.url,
      markdown,
      json,
      ...(metadata ? { metadata } : {}),
      ...(changesObj
        ? {
            changes: {
              changed: Boolean(changesObj.changed ?? changesObj.summary ?? changesObj.diff),
              summary:
                typeof changesObj.summary === 'string' && changesObj.summary.trim()
                  ? changesObj.summary.trim()
                  : typeof changesObj.diff === 'string' && changesObj.diff.trim()
                    ? changesObj.diff.trim()
                    : null,
            },
          }
        : {}),
    };
  }

  /**
   * Fix #5: POST /v1/web/search with `numResults <= 10` and `highlights` omitted by default (1 cr).
   */
  async search(uid: string, params: SearchParams): Promise<SearchResultItem[]> {
    const numResults = Math.max(1, Math.min(params.numResults ?? params.limit ?? 10, 10));
    const payload: Record<string, unknown> = {
      query: params.query,
      numResults,
    };
    if (params.highlights === true) {
      payload.highlights = true;
    }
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
      (Array.isArray((data.data as Record<string, unknown> | undefined)?.results)
        ? ((data.data as Record<string, unknown>).results as unknown[])
        : null) ??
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

  /**
   * Fix #3: POST /v1/web/answers with strict `additionalProperties: false` schema:
   * `{ mode, task, json_format (example object), controls: { sources } }`.
   */
  async answers(uid: string, params: AnswersParams): Promise<AnswersResult> {
    const task = (params.task ?? params.query ?? '').slice(0, 2000);
    const payload: Record<string, unknown> = {
      mode: params.mode ?? 'fast',
      task,
    };

    const jsonFormatExample = params.jsonFormatExample ?? params.jsonFormat;
    if (jsonFormatExample) {
      payload.json_format = jsonFormatExample;
    }

    const sourcesList = params.sources ?? params.urls;
    if (sourcesList && sourcesList.length > 0) {
      payload.controls = {
        sources: sourcesList.slice(0, 20),
      };
    }

    const data = await this.requestJson<Record<string, unknown>>(
      uid,
      'POST',
      '/web/answers',
      payload
    );

    const inner = (data.data as Record<string, unknown> | undefined) ?? data;
    let structured =
      (data.json_content as Record<string, unknown> | undefined) ??
      (inner.json_content as Record<string, unknown> | undefined) ??
      (inner.structured as Record<string, unknown> | undefined) ??
      (inner.json as Record<string, unknown> | undefined);

    const answerRaw =
      typeof data.content === 'string'
        ? data.content
        : typeof inner.answer === 'string'
          ? inner.answer
          : typeof data.answer === 'string'
            ? data.answer
            : structured
              ? JSON.stringify(structured)
              : JSON.stringify(inner);

    if (!structured && typeof answerRaw === 'string') {
      try {
        const parsed = JSON.parse(answerRaw);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          structured = parsed as Record<string, unknown>;
        }
      } catch {
        structured = undefined;
      }
    }

    const rawSources = Array.isArray(data.sources)
      ? data.sources
      : Array.isArray(inner.sources)
        ? inner.sources
        : [];
    const sources = rawSources
      .map((s) =>
        typeof s === 'string' ? s : String((s as Record<string, unknown>)?.url ?? '')
      )
      .filter((s) => s.length > 0);

    const partial = Boolean(data.partial ?? inner.partial ?? false);

    return {
      answer: answerRaw,
      structured,
      sources,
      partial,
    };
  }

  /**
   * NEW #6: POST /v1/parse?extension=pdf|docx with raw binary Buffer body (1 credit/file).
   */
  async parseFile(uid: string, params: ParseFileParams): Promise<ParseFileResult> {
    const extension = params.extension === 'docx' ? 'docx' : 'pdf';
    const contentType =
      extension === 'pdf'
        ? 'application/pdf'
        : 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

    return this.semaphore.run(uid, () =>
      this.tokenManager.executeWithToken(uid, async (accessToken) => {
        const url = `${this.config.contextApiBaseUrl}/parse?extension=${encodeURIComponent(extension)}`;
        const resp = await this.fetchImpl(url, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${accessToken}`,
            'Content-Type': contentType,
            Accept: 'application/json',
          },
          body: new Uint8Array(params.buffer),
        });

        if (resp.status === 401) {
          throw new UpstreamUnauthorizedError();
        }

        const payload = (await resp.json().catch(() => ({}))) as Record<string, unknown>;
        if (!resp.ok) {
          const errorObj = payload.error as Record<string, unknown> | undefined;
          const errCode = String(errorObj?.code ?? payload.code ?? '');
          if (resp.status === 402 || errCode === 'USAGE_EXCEEDED') {
            this.usageCache.invalidate(uid);
            throw new LowCreditsError(0, 1);
          }
          throw new AppError(
            resp.status >= 400 && resp.status < 500 ? resp.status : 502,
            'CONTEXT_API_ERROR',
            String(
              payload.message ||
                errorObj?.message ||
                `Context.dev parse API returned HTTP ${resp.status}`
            )
          );
        }

        const inner = (payload.data as Record<string, unknown> | undefined) ?? payload;
        const markdown =
          typeof payload.markdown === 'string'
            ? payload.markdown
            : typeof inner.markdown === 'string'
              ? inner.markdown
              : typeof payload.text === 'string'
                ? payload.text
                : '';

        return {
          markdown,
          creditsUsed: 1,
        };
      })
    );
  }

  /**
   * Fix #1: POST /v1/brand with `{ type: 'by_domain', domain }`.
   * Returns `null` on HTTP 400 NOT_FOUND (0 credits) instead of throwing.
   */
  async brandRetrieve(uid: string, domain: string): Promise<BrandRetrieveResult | null> {
    const data = await this.requestJson<Record<string, unknown>>(
      uid,
      'POST',
      '/brand',
      {
        type: 'by_domain',
        domain,
      },
      { allowBrandNotFound: true }
    );

    if (data.__brandNotFound) {
      return null;
    }

    const brand =
      (data.brand as Record<string, unknown> | undefined) ??
      (data.data as Record<string, unknown> | undefined) ??
      data;

    const logos = Array.isArray(brand.logos)
      ? (brand.logos as Array<Record<string, unknown>>)
      : [];
    const iconLogo =
      logos.find((l) => l?.mode === 'icon' || l?.type === 'icon') ??
      logos.find((l) => l?.type === 'logo') ??
      logos[0];

    const colors = Array.isArray(brand.colors)
      ? (brand.colors as Array<Record<string, unknown>>)
      : [];
    const firstColor = colors[0];

    return {
      domain,
      name: typeof brand.name === 'string' && brand.name.trim() ? brand.name.trim() : domain,
      logoUrl:
        typeof iconLogo?.url === 'string'
          ? iconLogo.url
          : typeof brand.logoUrl === 'string'
            ? brand.logoUrl
            : typeof brand.logo === 'string'
              ? brand.logo
              : null,
      accentColor:
        typeof firstColor?.hex === 'string'
          ? firstColor.hex
          : typeof brand.accentColor === 'string'
            ? brand.accentColor
            : '#1D85FF',
    };
  }

  async listMonitors(uid: string): Promise<MonitorDTO[]> {
    const data = await this.requestJson<Record<string, unknown>>(uid, 'GET', '/monitors');
    const items = (
      Array.isArray(data.monitors)
        ? data.monitors
        : Array.isArray(data.data)
          ? data.data
          : []
    ) as Array<Record<string, unknown>>;

    return items.map((m) => {
      const targetObj = m.target as Record<string, unknown> | undefined;
      const scheduleObj = m.schedule as Record<string, unknown> | undefined;
      const monitorType: 'search' | 'page' =
        targetObj?.type === 'page' || typeof m.url === 'string' ? 'page' : 'search';
      const targetStr = String(
        targetObj?.url ?? targetObj?.query ?? m.url ?? m.query ?? m.target ?? ''
      );
      const schedule: MonitorCadence =
        scheduleObj?.frequency !== undefined
          ? daysToCadence(scheduleObj.frequency)
          : m.schedule === 'daily' || m.schedule === 'weekly' || m.schedule === 'every_3_days'
            ? (m.schedule as MonitorCadence)
            : monitorType === 'page'
              ? 'weekly'
              : 'every_3_days';

      return {
        id: String(m.id ?? ''),
        label: String(m.name ?? m.label ?? 'Deadline monitor'),
        target: targetStr,
        kind: m.kind === 'custom' || monitorType === 'page' ? 'custom' : 'default',
        monitorType,
        active: m.active !== false && m.status !== 'paused',
        schedule,
        lastRunAt: typeof m.lastRunAt === 'string' ? m.lastRunAt : null,
        changesCount: typeof m.changesCount === 'number' ? m.changesCount : 0,
      };
    });
  }

  /**
   * Fix #4: POST /v1/monitors with `{ mode: 'web', name, target, change_detection, schedule }`.
   */
  async createMonitor(uid: string, params: CreateMonitorParams): Promise<MonitorDTO> {
    const monitorType: 'search' | 'page' =
      params.type ?? (params.target.startsWith('https://') ? 'page' : 'search');
    const schedule: MonitorCadence =
      params.schedule ?? (monitorType === 'page' ? 'weekly' : 'every_3_days');
    const frequency = cadenceToDays(schedule);

    const targetPayload =
      monitorType === 'page'
        ? {
            type: 'page',
            url: params.target,
            ...(params.instructions ? { instructions: params.instructions } : {}),
          }
        : {
            type: 'search',
            query: params.target,
            ...(params.instructions ? { instructions: params.instructions } : {}),
          };

    const payload = {
      mode: 'web',
      name: params.label.slice(0, 200),
      target: targetPayload,
      change_detection: { type: 'semantic' },
      schedule: {
        type: 'interval',
        frequency,
        unit: 'days',
      },
    };

    const data = await this.requestJson<Record<string, unknown>>(
      uid,
      'POST',
      '/monitors',
      payload
    );
    const inner = (data.data as Record<string, unknown> | undefined) ?? data;
    return {
      id: String(inner.id ?? `mon_${Date.now()}`),
      label: params.label,
      target: params.target,
      kind: params.kind,
      monitorType,
      active: true,
      schedule,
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
    const scheduleObj = inner.schedule as Record<string, unknown> | undefined;
    const schedule: MonitorCadence =
      scheduleObj?.frequency !== undefined
        ? daysToCadence(scheduleObj.frequency)
        : inner.schedule === 'daily' ||
            inner.schedule === 'weekly' ||
            inner.schedule === 'every_3_days'
          ? (inner.schedule as MonitorCadence)
          : 'every_3_days';

    return {
      id: String(inner.id ?? monitorId),
      label: String(inner.name ?? inner.label ?? 'Monitor'),
      target: String(inner.url ?? inner.query ?? inner.target ?? ''),
      kind: inner.kind === 'custom' ? 'custom' : 'default',
      active: params.active,
      schedule,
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
      const items = (
        Array.isArray(data.monitors)
          ? data.monitors
          : Array.isArray(data.data)
            ? data.data
            : []
      ) as Array<Record<string, unknown>>;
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
