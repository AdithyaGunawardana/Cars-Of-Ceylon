// Small, dependency-free circuit breaker. Pure logic: the clock is injected, nothing is logged or awaited here.
//
//   closed    calls go through; consecutive failures are counted (a success resets the count).
//   open      after `failureThreshold` consecutive failures: callers must skip the protected resource until
//             `cooldownMs` has passed.
//   half-open after the cooldown exactly one probe call is allowed. Success closes the breaker, failure re-opens it
//             for another cooldown. Other callers keep skipping while the probe is in flight (a probe that never
//             reports is given up after another cooldown so the breaker cannot stick).
//
// Usage: `if (breaker.canAttempt()) { try { await call(); breaker.recordSuccess(); } catch { breaker.recordFailure(); } }`
// recordSuccess/recordFailure return the transition they caused (or null) so the caller can log once per change.

export type CircuitState = "closed" | "open" | "half-open";
export type CircuitTransition = "opened" | "closed";

export type CircuitBreakerOptions = {
  /** Consecutive failures that open the breaker. */
  failureThreshold: number;
  /** How long the breaker stays open before a probe is allowed. */
  cooldownMs: number;
  /** Clock in epoch milliseconds. Defaults to Date.now; tests inject a fake. */
  now?: () => number;
};

export class CircuitBreaker {
  private readonly failureThreshold: number;
  private readonly cooldownMs: number;
  private readonly now: () => number;

  private failures = 0;
  private openedAt: number | null = null; // set while open or half-open
  private probeStartedAt: number | null = null; // set while a half-open probe is in flight

  constructor(options: CircuitBreakerOptions) {
    this.failureThreshold = Math.max(1, options.failureThreshold);
    this.cooldownMs = Math.max(0, options.cooldownMs);
    this.now = options.now ?? Date.now;
  }

  get state(): CircuitState {
    if (this.openedAt === null) return "closed";
    return this.now() - this.openedAt >= this.cooldownMs ? "half-open" : "open";
  }

  /** True when the caller should try the protected resource. In half-open this hands out the single probe. */
  canAttempt(): boolean {
    const state = this.state;
    if (state === "closed") return true;
    if (state === "open") return false;

    const now = this.now();
    if (this.probeStartedAt !== null && now - this.probeStartedAt < this.cooldownMs) return false;
    this.probeStartedAt = now;
    return true;
  }

  recordSuccess(): CircuitTransition | null {
    const wasOpen = this.openedAt !== null;
    this.failures = 0;
    this.openedAt = null;
    this.probeStartedAt = null;
    return wasOpen ? "closed" : null;
  }

  recordFailure(): CircuitTransition | null {
    if (this.openedAt !== null) {
      // A failed half-open probe (or a late failure from a call started before opening): restart the cooldown.
      this.openedAt = this.now();
      this.probeStartedAt = null;
      return null;
    }

    this.failures += 1;
    if (this.failures < this.failureThreshold) return null;
    this.openedAt = this.now();
    this.probeStartedAt = null;
    return "opened";
  }
}
