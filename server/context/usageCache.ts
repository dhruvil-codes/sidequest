import type { UsageDTO } from '../../shared/types.js';

export const USAGE_CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes

export class UsageCache {
  private readonly entries = new Map<string, { value: UsageDTO; expiresAt: number }>();

  constructor(private readonly ttlMs: number = USAGE_CACHE_TTL_MS) {}

  get(uid: string, nowMs: number = Date.now()): UsageDTO | null {
    const entry = this.entries.get(uid);
    if (!entry) return null;
    if (entry.expiresAt <= nowMs) {
      this.entries.delete(uid);
      return null;
    }
    return entry.value;
  }

  set(uid: string, value: UsageDTO, nowMs: number = Date.now()): void {
    this.entries.set(uid, {
      value,
      expiresAt: nowMs + this.ttlMs,
    });
  }

  invalidate(uid: string): void {
    this.entries.delete(uid);
  }

  clear(): void {
    this.entries.clear();
  }
}
