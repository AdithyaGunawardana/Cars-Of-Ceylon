// Fixed-window rate limiter on top of a pluggable store (see rate-limit-store.ts).
//
// RATE_LIMIT_STORE selects the backend:
//   memory   (default) per-process counters; state is not shared between server instances.
//   postgres counters in the app's Postgres database, shared by every instance.
// To add another backend (for example Redis), implement RateLimitStore and add a case to `createRateLimitStore`.
import { logger } from "@/lib/logger";
import { PostgresRateLimitStore } from "@/lib/rate-limit-postgres-store";
import { MemoryRateLimitStore, type RateLimitStore } from "@/lib/rate-limit-store";

export type { RateLimitHit, RateLimitStore } from "@/lib/rate-limit-store";

export type RateLimitResult = {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
};

export const RATE_LIMIT_STORE_NAMES = ["memory", "postgres"] as const;
export type RateLimitStoreName = (typeof RATE_LIMIT_STORE_NAMES)[number];

// Always available: the default store and the fallback when a shared store errors.
const memoryStore = new MemoryRateLimitStore();

export function createRateLimitStore(name: RateLimitStoreName): RateLimitStore {
  switch (name) {
    case "memory":
      return memoryStore;
    case "postgres":
      return new PostgresRateLimitStore();
    // Redis seam: `case "redis": return new RedisRateLimitStore(...)` once a client is added.
  }
}

export function resolveRateLimitStoreName(raw = process.env.RATE_LIMIT_STORE): RateLimitStoreName {
  const name = (raw ?? "").trim().toLowerCase() || "memory";
  if ((RATE_LIMIT_STORE_NAMES as readonly string[]).includes(name)) return name as RateLimitStoreName;
  throw new Error(`Unknown RATE_LIMIT_STORE "${raw}". Use one of: ${RATE_LIMIT_STORE_NAMES.join(", ")}.`);
}

let override: RateLimitStore | null = null;
let active: { name: RateLimitStoreName; store: RateLimitStore } | null = null;

export function getRateLimitStore(): RateLimitStore {
  if (override) return override;
  const name = resolveRateLimitStoreName();
  if (!active || active.name !== name) active = { name, store: createRateLimitStore(name) };
  return active.store;
}

// Replace the store (tests, or custom wiring). Pass null to go back to the env-selected store.
export function setRateLimitStore(store: RateLimitStore | null) {
  override = store;
}

export async function rateLimit(key: string, limit: number, windowMs: number): Promise<RateLimitResult> {
  const store = getRateLimitStore();
  const now = Date.now();

  let hit;
  try {
    hit = await store.hit(key, windowMs, now);
  } catch (error) {
    if (store === memoryStore) throw error;
    // A broken shared store must not take the endpoint down or disable throttling: degrade to per-instance counters.
    logger.error("Rate limit store failed, falling back to in-memory counters", { error });
    hit = await memoryStore.hit(key, windowMs, now);
  }

  if (hit.count === 1) return { allowed: true, remaining: limit - 1, retryAfterSeconds: 0 };

  const retryAfterSeconds = Math.max(1, Math.ceil((hit.resetAt - now) / 1000));
  if (hit.count > limit) return { allowed: false, remaining: 0, retryAfterSeconds };
  return { allowed: true, remaining: limit - hit.count, retryAfterSeconds: 0 };
}

// Best-effort client IP. x-forwarded-for is only trustworthy behind a proxy that overwrites it.
export function getClientIp(headers: { get(name: string): string | null }) {
  const forwarded = headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0]!.trim() || "unknown";
  return headers.get("x-real-ip") ?? "unknown";
}

// Delete expired windows from the selected store (the memory store sweeps itself; Postgres rows are also purged on write).
export function purgeExpiredRateLimits(now = Date.now()) {
  return getRateLimitStore().purgeExpired(now);
}

// The in-memory counters are cleared synchronously, so callers that do not await still start from a clean slate.
export function resetRateLimits(): Promise<void> {
  memoryStore.clear();
  const store = getRateLimitStore();
  return store === memoryStore ? Promise.resolve() : store.reset();
}
