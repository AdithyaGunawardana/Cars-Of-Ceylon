import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mail = vi.hoisted(() => ({ sendMail: vi.fn(), createTransport: vi.fn() }));
vi.mock("nodemailer", () => ({ default: { createTransport: mail.createTransport } }));
const log = vi.hoisted(() => ({ error: vi.fn() }));
vi.mock("@/lib/logger", () => ({ logger: log }));

import { clearOutbox, getMailTransportKind, outbox, sendMail } from "@/lib/mailer";

const msg = { to: "a@b.lk", subject: "Hi", text: "secret-link" };

beforeEach(() => {
  vi.resetAllMocks();
  mail.createTransport.mockReturnValue({ sendMail: mail.sendMail });
  vi.stubEnv("MAIL_TRANSPORT", "");
  vi.stubEnv("SMTP_URL", "");
  vi.stubEnv("MAIL_FROM", "");
  clearOutbox();
});
afterEach(() => vi.unstubAllEnvs());

describe("transport selection", () => {
  it("falls back to log when SMTP_URL is unset", () => expect(getMailTransportKind()).toBe("log"));
  it("uses smtp when SMTP_URL is set", () => {
    vi.stubEnv("SMTP_URL", "smtp://x");
    expect(getMailTransportKind()).toBe("smtp");
  });
  it("memory wins over smtp", () => {
    vi.stubEnv("SMTP_URL", "smtp://x");
    vi.stubEnv("MAIL_TRANSPORT", "memory");
    expect(getMailTransportKind()).toBe("memory");
  });
});

describe("sendMail", () => {
  it("captures in the outbox for the memory transport", async () => {
    vi.stubEnv("MAIL_TRANSPORT", "memory");
    await sendMail(msg);
    expect(outbox).toEqual([msg]);
    expect(mail.createTransport).not.toHaveBeenCalled();
  });

  it("delivers through nodemailer with the configured sender", async () => {
    vi.stubEnv("SMTP_URL", "smtp://x");
    vi.stubEnv("MAIL_FROM", "CoC <c@x.lk>");
    await sendMail(msg);
    expect(mail.createTransport).toHaveBeenCalledWith("smtp://x");
    expect(mail.sendMail).toHaveBeenCalledWith({ from: "CoC <c@x.lk>", ...msg });
  });

  it("prints to the console in development when unconfigured", async () => {
    vi.stubEnv("NODE_ENV", "development");
    const spy = vi.spyOn(console, "log").mockImplementation(() => {});
    await sendMail(msg);
    expect(spy.mock.calls[0][0]).toContain("secret-link");
    spy.mockRestore();
  });

  it("never prints the body in production, logs an error instead", async () => {
    vi.stubEnv("NODE_ENV", "production");
    const spy = vi.spyOn(console, "log").mockImplementation(() => {});
    await sendMail(msg);
    expect(spy).not.toHaveBeenCalled();
    expect(log.error).toHaveBeenCalled();
    expect(mail.createTransport).not.toHaveBeenCalled();
    spy.mockRestore();
  });
});
