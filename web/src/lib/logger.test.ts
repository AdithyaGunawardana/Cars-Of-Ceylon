import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { logger, redact, redactString, REDACTED, reportError } from "./logger";

describe("logger", () => {
  const log = vi.spyOn(console, "log").mockImplementation(() => {});
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  const error = vi.spyOn(console, "error").mockImplementation(() => {});

  beforeEach(() => {
    vi.stubEnv("NODE_ENV", "test");
    vi.stubEnv("LOG_LEVEL", "");
  });
  afterEach(() => vi.unstubAllEnvs());

  it("emits one JSON line with level, time, msg and context", () => {
    logger.info("hello", { requestId: "r1" });
    const parsed = JSON.parse(log.mock.calls[0][0] as string);
    expect(parsed.level).toBe("info");
    expect(parsed.msg).toBe("hello");
    expect(parsed.context).toEqual({ requestId: "r1" });
    expect(new Date(parsed.time).toISOString()).toBe(parsed.time);
  });

  it("omits context when none is given and routes errors to console.error", () => {
    logger.error("boom");
    expect(JSON.parse(error.mock.calls[0][0] as string)).not.toHaveProperty("context");
  });

  it("filters by LOG_LEVEL", () => {
    vi.stubEnv("LOG_LEVEL", "warn");
    logger.info("no");
    logger.warn("yes");
    expect(log).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledTimes(1);
    vi.stubEnv("LOG_LEVEL", "silent");
    logger.error("no");
    expect(error).not.toHaveBeenCalled();
  });

  it("defaults to info", () => {
    logger.debug("hidden");
    expect(log).not.toHaveBeenCalled();
  });

  it("redacts sensitive keys, nested and in arrays", () => {
    const out = redact({
      password: "p",
      nested: { accessToken: "t", Cookie: "c", authorization: "Bearer x", userEmail: "a@b.c", ok: 1 },
      list: [{ email: "a@b.c", id: 2 }],
    });
    expect(out).toEqual({
      password: REDACTED,
      nested: { accessToken: REDACTED, Cookie: REDACTED, authorization: REDACTED, userEmail: REDACTED, ok: 1 },
      list: [{ email: REDACTED, id: 2 }],
    });
  });

  it("serializes Error instances and survives cycles", () => {
    const cyc: Record<string, unknown> = {};
    cyc.self = cyc;
    logger.error("x", { err: new Error("bad"), cyc });
    const parsed = JSON.parse(error.mock.calls[0][0] as string);
    expect(parsed.context.err.message).toBe("bad");
    expect(parsed.context.cyc.self).toBe("[Circular]");
  });

  it("pretty-prints in development", () => {
    vi.stubEnv("NODE_ENV", "development");
    logger.info("hi", { a: 1 });
    const line = log.mock.calls[0][0] as string;
    expect(line).toContain("INFO");
    expect(line).toContain("hi");
    expect(() => JSON.parse(line)).toThrow();
  });

  it("reportError logs the error and never throws", () => {
    reportError(new Error("kaboom"), { path: "/x", token: "secret" });
    const parsed = JSON.parse(error.mock.calls[0][0] as string);
    expect(parsed.msg).toBe("kaboom");
    expect(parsed.context.token).toBe(REDACTED);
    expect(() => reportError("string failure")).not.toThrow();
  });

  it("redactString masks URL credentials, signed query params, bearer/JWT tokens and emails", () => {
    expect(redactString("connect postgres://user:pw@db:5432/x failed")).not.toMatch(/user|pw@/);
    expect(redactString("https://b.s3.amazonaws.com/k?X-Amz-Signature=abc123&a=1")).toBe(
      `https://b.s3.amazonaws.com/k?X-Amz-Signature=${REDACTED}&a=1`,
    );
    expect(redactString("Authorization: Bearer abc.def")).toBe(`Authorization: Bearer ${REDACTED}`);
    expect(redactString("jwt eyJhbGciOi.eyJzdWIiOi.sig")).toBe(`jwt ${REDACTED}`);
    expect(redactString("no mail for jane@example.com")).toBe(`no mail for ${REDACTED}`);
    expect(redactString("plain message")).toBe("plain message");
  });

  it("redacts secrets inside error messages and log messages", () => {
    logger.error("send to jane@example.com failed", { error: new Error("bad smtp://u:p@host") });
    const out = error.mock.calls[0][0] as string;
    expect(out).not.toContain("jane@example.com");
    expect(out).not.toContain("u:p@");
  });
});
