// Storage seam for the rate limiter.
//
// A store owns the fixed-window counters. `rateLimit()` (see rate-limit.ts) only decides allow/deny from what the
// store reports, so supporting a new backend (for example Redis with INCR + PEXPIRE) means implementing this
// interface and registering it in `createRateLimitStore` in rate-limit.ts. Nothing else changes.

export type RateLimitHit = {
  /** Requests counted in the current window, including this one. */
  count: number;
  /** Epoch milliseconds at which the current window ends. */
  resetAt: number;
};

export interface RateLimitStore {
  /**
   * Atomically count one request for `key`. If the key has no live window (missing or `resetAt <= now`) a new window
   * of `windowMs` starts with count 1. Must be safe to call concurrently from several server instances.
   */
  hit(key: string, windowMs: number, now: number): Promise<RateLimitHit>;
  /** Remove every counter. Used by tests. */
  reset(): Promise<void>;
  /** Delete windows that ended at or before `now`. Returns how many were removed. */
  purgeExpired(now: number): Promise<number>;
  /** Delete every counter whose key starts with `prefix` (literal match, no wildcards). Returns how many were removed. */
  deleteByPrefix(prefix: string): Promise<number>;
}

// Per-process store: the default. State is not shared between server instances.
export class MemoryRateLimitStore implements RateLimitStore {
  private readonly buckets = new Map<string, RateLimitHit>();
  private lastSweep = 0;

  // The body has no await, so a hit is atomic within one process.
  async hit(key: string, windowMs: number, now: number): Promise<RateLimitHit> {
    // Opportunistic cleanup so the map cannot grow without bound.
    if (now - this.lastSweep > 60_000) {
      this.lastSweep = now;
      this.sweep(now);
    }

    const existing = this.buckets.get(key);
    if (!existing || existing.resetAt <= now) {
      const fresh = { count: 1, resetAt: now + windowMs };
      this.buckets.set(key, fresh);
      return { ...fresh };
    }

    existing.count += 1;
    return { ...existing };
  }

  async reset(): Promise<void> {
    this.clear();
  }

  // Synchronous variant so callers that cannot await still reset immediately.
  clear() {
    this.buckets.clear();
    this.lastSweep = 0;
  }

  async purgeExpired(now: number): Promise<number> {
    return this.sweep(now);
  }

  async deleteByPrefix(prefix: string): Promise<number> {
    let removed = 0;
    for (const bucketKey of this.buckets.keys()) {
      if (bucketKey.startsWith(prefix)) {
        this.buckets.delete(bucketKey);
        removed += 1;
      }
    }
    return removed;
  }

  private sweep(now: number) {
    let removed = 0;
    for (const [bucketKey, bucket] of this.buckets) {
      if (bucket.resetAt <= now) {
        this.buckets.delete(bucketKey);
        removed += 1;
      }
    }
    return removed;
  }
}
