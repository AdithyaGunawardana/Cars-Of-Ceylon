// Fixed-window rate limiter on top of a pluggable store (see rate-limit-store.ts).
//
// RATE_LIMIT_STORE selects the backend:
//   memory   (default) per-process counters; state is not shared between server instances.
//   postgres counters in the app's Postgres database, shared by every instance.
// To add another backend (for example Redis), implement RateLimitStore and add a case to `createRateLimitStore`.
import { CircuitBreaker, type CircuitState } from "@/lib/circuit-breaker";
import { logger } from "@/lib/logger";
import { PostgresRateLimitStore } from "@/lib/rate-limit-postgres-store";
import { MemoryRateLimitStore, type RateLimitHit, type RateLimitStore } from "@/lib/rate-limit-store";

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

// Circuit breaker around shared stores. After this many consecutive failures the store is skipped (per-instance
// memory counters are used) for the cooldown, then one probe request tries it again.
export const RATE_LIMIT_BREAKER_FAILURE_THRESHOLD = 5;
export const RATE_LIMIT_BREAKER_COOLDOWN_MS = 30_000;

const breakers = new WeakMap<RateLimitStore, CircuitBreaker>();

function breakerFor(store: RateLimitStore): CircuitBreaker {
  let breaker = breakers.get(store);
  if (!breaker) {
    breaker = new CircuitBreaker({
      failureThreshold: RATE_LIMIT_BREAKER_FAILURE_THRESHOLD,
      cooldownMs: RATE_LIMIT_BREAKER_COOLDOWN_MS,
    });
    breakers.set(store, breaker);
  }
  return breaker;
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

export type RateLimitBreakerStatus = {
  store: RateLimitStoreName | "custom";
  // null for the memory store, which is never wrapped by a breaker.
  breaker: CircuitState | null;
};

// Read-only view for health checks. Never throws, creates no breaker and exposes no errors or connection details.
export function getRateLimitBreakerStatus(): RateLimitBreakerStatus {
  try {
    const store = getRateLimitStore();
    const name: RateLimitBreakerStatus["store"] = override ? "custom" : (active?.name ?? "custom");
    if (store === memoryStore) return { store: override ? "custom" : "memory", breaker: null };
    return { store: name, breaker: breakers.get(store)?.state ?? "closed" };
  } catch {
    return { store: "custom", breaker: null };
  }
}

export async function rateLimit(key: string, limit: number, windowMs: number): Promise<RateLimitResult> {
  const store = getRateLimitStore();
  const now = Date.now();

  let hit: RateLimitHit | undefined;
  if (store === memoryStore) {
    hit = await store.hit(key, windowMs, now);
  } else {
    const breaker = breakerFor(store);
    if (breaker.canAttempt()) {
      try {
        hit = await store.hit(key, windowMs, now);
        if (breaker.recordSuccess() === "closed") {
          logger.info("Rate limit store recovered, circuit closed");
        }
      } catch (error) {
        // A broken shared store must not take the endpoint down or disable throttling: degrade to per-instance counters.
        if (breaker.recordFailure() === "opened") {
          logger.error(
            `Rate limit store failed ${RATE_LIMIT_BREAKER_FAILURE_THRESHOLD} times in a row, circuit open: using in-memory counters for ${RATE_LIMIT_BREAKER_COOLDOWN_MS / 1000}s`,
            { error },
          );
        } else {
          logger.warn("Rate limit store failed, falling back to in-memory counters", { error });
        }
      }
    }
    // Breaker open (store skipped, nothing logged per request) or this attempt failed.
    hit ??= await memoryStore.hit(key, windowMs, now);
  }

  if (hit.count === 1) return { allowed: true, remaining: limit - 1, retryAfterSeconds: 0 };

  const retryAfterSeconds = Math.max(1, Math.ceil((hit.resetAt - now) / 1000));
  if (hit.count > limit) return { allowed: false, remaining: 0, retryAfterSeconds };
  return { allowed: true, remaining: limit - hit.count, retryAfterSeconds: 0 };
}

// Forget every counter whose key starts with `prefix` (for example when an account is unbanned). Best effort: a failing
// shared store is logged and never throws, so the caller's request is not affected. The in-memory counters (also the
// fallback when the shared store is down) are always cleared too.
export async function deleteRateLimitsByPrefix(prefix: string): Promise<number> {
  const store = getRateLimitStore();
  let removed = await memoryStore.deleteByPrefix(prefix);
  if (store === memoryStore) return removed;

  const breaker = breakerFor(store);
  if (!breaker.canAttempt()) return removed;
  try {
    removed += await store.deleteByPrefix(prefix);
    breaker.recordSuccess();
  } catch (error) {
    breaker.recordFailure();
    logger.warn("Rate limit store failed to delete counters by prefix", { error });
  }
  return removed;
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
