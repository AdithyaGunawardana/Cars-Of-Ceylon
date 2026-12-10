import { describe, expect, it } from "vitest";
import { CircuitBreaker } from "@/lib/circuit-breaker";

function setup(failureThreshold = 3, cooldownMs = 1000) {
  let time = 10_000;
  const breaker = new CircuitBreaker({ failureThreshold, cooldownMs, now: () => time });
  return {
    breaker,
    advance: (ms: number) => {
      time += ms;
    },
  };
}

describe("CircuitBreaker", () => {
  it("stays closed below the failure threshold", () => {
    const { breaker } = setup();
    expect(breaker.recordFailure()).toBeNull();
    expect(breaker.recordFailure()).toBeNull();
    expect(breaker.state).toBe("closed");
    expect(breaker.canAttempt()).toBe(true);
  });

  it("only counts consecutive failures: a success resets the count", () => {
    const { breaker } = setup();
    breaker.recordFailure();
    breaker.recordFailure();
    expect(breaker.recordSuccess()).toBeNull();
    breaker.recordFailure();
    breaker.recordFailure();
    expect(breaker.state).toBe("closed");
    expect(breaker.recordFailure()).toBe("opened");
  });

  it("opens at the threshold, reports the transition once and blocks attempts", () => {
    const { breaker, advance } = setup();
    breaker.recordFailure();
    breaker.recordFailure();
    expect(breaker.recordFailure()).toBe("opened");
    expect(breaker.state).toBe("open");
    expect(breaker.canAttempt()).toBe(false);
    advance(999);
    expect(breaker.state).toBe("open");
    expect(breaker.canAttempt()).toBe(false);
  });

  it("goes half-open after the cooldown and lets exactly one probe through", () => {
    const { breaker, advance } = setup();
    for (let i = 0; i < 3; i += 1) breaker.recordFailure();
    advance(1000);
    expect(breaker.state).toBe("half-open");
    expect(breaker.canAttempt()).toBe(true);
    expect(breaker.canAttempt()).toBe(false);
    expect(breaker.canAttempt()).toBe(false);
  });

  it("closes again when the probe succeeds, and reports it once", () => {
    const { breaker, advance } = setup();
    for (let i = 0; i < 3; i += 1) breaker.recordFailure();
    advance(1000);
    expect(breaker.canAttempt()).toBe(true);
    expect(breaker.recordSuccess()).toBe("closed");
    expect(breaker.state).toBe("closed");
    expect(breaker.canAttempt()).toBe(true);
    expect(breaker.recordSuccess()).toBeNull();
    // The failure count starts over after recovery.
    breaker.recordFailure();
    breaker.recordFailure();
    expect(breaker.state).toBe("closed");
  });

  it("re-opens for a full cooldown when the probe fails, without a second 'opened' transition", () => {
    const { breaker, advance } = setup();
    for (let i = 0; i < 3; i += 1) breaker.recordFailure();
    advance(1000);
    expect(breaker.canAttempt()).toBe(true);
    expect(breaker.recordFailure()).toBeNull();
    expect(breaker.state).toBe("open");
    expect(breaker.canAttempt()).toBe(false);
    advance(999);
    expect(breaker.canAttempt()).toBe(false);
    advance(1);
    expect(breaker.state).toBe("half-open");
    expect(breaker.canAttempt()).toBe(true);
  });

  it("gives up on a probe that never reports after another cooldown", () => {
    const { breaker, advance } = setup();
    for (let i = 0; i < 3; i += 1) breaker.recordFailure();
    advance(1000);
    expect(breaker.canAttempt()).toBe(true);
    advance(999);
    expect(breaker.canAttempt()).toBe(false);
    advance(1);
    expect(breaker.canAttempt()).toBe(true);
  });

  it("treats a threshold below 1 as 1", () => {
    const { breaker } = setup(0);
    expect(breaker.recordFailure()).toBe("opened");
  });
});
