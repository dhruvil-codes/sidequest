import type { BrandDTO } from '../../shared/types.js';
import type { ContextDevClient } from '../context/client.js';
import type { BrandCacheRow, SidequestDatabase } from '../db/database.js';
import { extractNormalizedDomain } from './urlDedup.js';

export const BRAND_CACHE_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days

export class BrandService {
  constructor(
    private readonly database: SidequestDatabase,
    private readonly contextClient: ContextDevClient
  ) {}

  getCachedBrand(rawDomain: string, nowMs: number = Date.now()): BrandDTO | null {
    const domain = extractNormalizedDomain(rawDomain);
    const row = this.database.db
      .prepare('SELECT * FROM brand_cache WHERE domain = ?')
      .get(domain) as BrandCacheRow | undefined;

    if (!row || row.expires_at <= nowMs) {
      return null;
    }

    return {
      domain: row.domain,
      name: row.name,
      logoUrl: row.logo_url,
      accentColor: row.accent_color || '#1D85FF',
    };
  }

  async resolveBrand(uid: string, rawDomain: string, fallbackName?: string): Promise<BrandDTO> {
    const domain = extractNormalizedDomain(rawDomain);
    const now = Date.now();
    const cached = this.getCachedBrand(domain, now);
    if (cached) {
      return cached;
    }

    let brand: BrandDTO;
    try {
      const fetched = await this.contextClient.brandRetrieve(uid, domain);
      brand = {
        domain,
        name: fetched.name || fallbackName || domain,
        logoUrl: fetched.logoUrl,
        accentColor: fetched.accentColor || '#1D85FF',
      };
    } catch {
      brand = {
        domain,
        name: fallbackName || domain,
        logoUrl: null,
        accentColor: '#1D85FF',
      };
    }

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
    return {
      domain: extractNormalizedDomain(domain),
      name: fallbackName,
      logoUrl: null,
      accentColor: '#1D85FF',
    };
  }
}
