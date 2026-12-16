import type { BrandDTO } from '../../shared/types.js';
import type { ContextDevClient } from '../context/client.js';
import type { BrandCacheRow, SidequestDatabase } from '../db/database.js';
import { extractNormalizedDomain } from './urlDedup.js';

export const BRAND_CACHE_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days

const LOGO_LINK_BASE_URL = 'https://logos.context.dev/';

const DETERMINISTIC_ACCENTS = [
  '#1D6FE2',
  '#197A4B',
  '#B7720B',
  '#6D3FD6',
  '#C83254',
] as const;

function pickAccentForDomain(domain: string): string {
  let hash = 0;
  for (let i = 0; i < domain.length; i += 1) {
    hash = (hash * 31 + domain.charCodeAt(i)) >>> 0;
  }
  return DETERMINISTIC_ACCENTS[hash % DETERMINISTIC_ACCENTS.length];
}

/**
 * Pure Context.dev Logo Link URL builder (0 user credits).
 * Returns `null` when CONTEXT_LOGO_CLIENT_ID is unset or domain is empty so the UI
 * falls back cleanly to a Quartz monogram.
 */
export function buildLogoLinkUrl(domain: string, clientId: string): string | null {
  const cleanClientId = clientId.trim();
  const cleanDomain = extractNormalizedDomain(domain).trim();
  if (!cleanClientId || !cleanDomain || !cleanDomain.includes('.')) {
    return null;
  }
  const params = new URLSearchParams({
    publicClientId: cleanClientId,
    domain: cleanDomain,
    type: 'icon',
  });
  return `${LOGO_LINK_BASE_URL}?${params.toString()}`;
}

export class BrandService {
  constructor(
    private readonly database: SidequestDatabase,
    private readonly contextClient: ContextDevClient,
    private readonly logoClientId: string = ''
  ) {}

  isLogoLinkEnabled(): boolean {
    return this.logoClientId.trim().length > 0;
  }

  getCachedBrand(rawDomain: string, nowMs: number = Date.now()): BrandDTO | null {
    const domain = extractNormalizedDomain(rawDomain);
    const row = this.database.db
      .prepare('SELECT * FROM brand_cache WHERE domain = ?')
      .get(domain) as BrandCacheRow | undefined;

    if (!row || row.expires_at <= nowMs) {
      return null;
    }

    const logoLinkUrl = buildLogoLinkUrl(domain, this.logoClientId);
    if (logoLinkUrl) {
      return {
        domain: row.domain,
        name: row.name,
        logoUrl: logoLinkUrl,
        accentColor: row.accent_color || pickAccentForDomain(domain),
        logoSource: 'logo_link',
      };
    }

    return {
      domain: row.domain,
      name: row.name,
      logoUrl: row.logo_url,
      accentColor: row.accent_color || pickAccentForDomain(domain),
      logoSource: row.logo_url ? 'brand_api' : 'monogram',
    };
  }

  /**
   * Resolves organization brand metadata at 0 user credits:
   * - Uses Context.dev Logo Link (`logos.context.dev`) when CONTEXT_LOGO_CLIENT_ID is configured.
   * - Falls back to deterministic Quartz monogram when unset.
   * Never spends 10 user credits on POST /v1/brand during discovery.
   */
  async resolveBrand(
    _uid: string,
    rawDomain: string,
    fallbackName?: string
  ): Promise<BrandDTO> {
    const domain = extractNormalizedDomain(rawDomain);
    const now = Date.now();
    const cached = this.getCachedBrand(domain, now);
    if (cached) {
      return cached;
    }

    const logoLinkUrl = buildLogoLinkUrl(domain, this.logoClientId);
    const brand: BrandDTO = {
      domain,
      name: fallbackName || domain,
      logoUrl: logoLinkUrl,
      accentColor: pickAccentForDomain(domain),
      logoSource: logoLinkUrl ? 'logo_link' : 'monogram',
    };

    // Never store fetched Logo Link image bytes — only cache domain metadata/URL string.
    this.database.db
      .prepare(
        `INSERT INTO brand_cache (domain, name, logo_url, accent_color, fetched_at, expires_at)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(domain) DO UPDATE SET
           name = excluded.name,
           logo_url = excluded.logo_url,
           accent_color = excluded.accent_color,
           fetched_at = excluded.fetched_at,
           expires_at = excluded.expires_at`
      )
      .run(
        brand.domain,
        brand.name,
        brand.logoUrl,
        brand.accentColor,
        now,
        now + BRAND_CACHE_TTL_MS
      );

    return brand;
  }

  /**
   * Explicit opt-in 10-credit POST /v1/brand lookup (never called during automated discovery).
   */
  async resolveBrandViaApi(
    uid: string,
    rawDomain: string,
    fallbackName?: string
  ): Promise<BrandDTO> {
    const domain = extractNormalizedDomain(rawDomain);
    const fetched = await this.contextClient.brandRetrieve(uid, domain);
    if (!fetched) {
      return this.getFallbackOrCachedBrand(domain, fallbackName || domain);
    }
    const now = Date.now();
    const brand: BrandDTO = {
      domain,
      name: fetched.name || fallbackName || domain,
      logoUrl: fetched.logoUrl,
      accentColor: fetched.accentColor || pickAccentForDomain(domain),
      logoSource: fetched.logoUrl ? 'brand_api' : 'monogram',
    };
    this.database.db
      .prepare(
        `INSERT INTO brand_cache (domain, name, logo_url, accent_color, fetched_at, expires_at)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(domain) DO UPDATE SET
           name = excluded.name,
           logo_url = excluded.logo_url,
           accent_color = excluded.accent_color,
           fetched_at = excluded.fetched_at,
           expires_at = excluded.expires_at`
      )
      .run(
        brand.domain,
        brand.name,
        brand.logoUrl,
        brand.accentColor,
        now,
        now + BRAND_CACHE_TTL_MS
      );
    return brand;
  }

  getFallbackOrCachedBrand(domain: string, fallbackName: string): BrandDTO {
    const cached = this.getCachedBrand(domain);
    if (cached) return cached;
    const cleanDomain = extractNormalizedDomain(domain);
    const logoLinkUrl = buildLogoLinkUrl(cleanDomain, this.logoClientId);
    return {
      domain: cleanDomain,
      name: fallbackName,
      logoUrl: logoLinkUrl,
      accentColor: pickAccentForDomain(cleanDomain),
      logoSource: logoLinkUrl ? 'logo_link' : 'monogram',
    };
  }
}
