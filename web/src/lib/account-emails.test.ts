import { beforeEach, describe, expect, it, vi } from "vitest";

const issueToken = vi.fn();
const sendMail = vi.fn();
vi.mock("@/lib/auth-tokens", () => ({ issueToken: (...a: unknown[]) => issueToken(...a) }));
vi.mock("@/lib/mailer", () => ({ sendMail: (...a: unknown[]) => sendMail(...a) }));
vi.mock("@/lib/site", () => ({ getSiteUrl: () => "https://example.test", SITE_NAME: "Cars of Ceylon" }));

import { sendPasswordResetEmail, sendVerificationEmail } from "@/lib/account-emails";

beforeEach(() => {
  issueToken.mockReset();
  sendMail.mockReset();
});

describe("sendPasswordResetEmail", () => {
  it("issues a reset token and mails the recipient a reset link", async () => {
    issueToken.mockResolvedValue("tok/en+1");
    await sendPasswordResetEmail("a@b.test");
    expect(issueToken).toHaveBeenCalledWith("reset", "a@b.test");
    const msg = sendMail.mock.calls[0][0];
    expect(msg.to).toBe("a@b.test");
    expect(msg.subject).toBe("Reset your Cars of Ceylon password");
    expect(msg.text).toContain("https://example.test/reset-password?token=tok%2Fen%2B1");
    expect(msg.text).toContain("1 hour");
  });

  it("never puts the email address or a password in the body", async () => {
    issueToken.mockResolvedValue("abc");
    await sendPasswordResetEmail("secret.person@b.test");
    expect(sendMail.mock.calls[0][0].text).not.toContain("secret.person@b.test");
    expect(sendMail.mock.calls[0][0].text.toLowerCase()).not.toContain("password:");
  });

  it("does not send when token issuing fails", async () => {
    issueToken.mockRejectedValue(new Error("db down"));
    await expect(sendPasswordResetEmail("a@b.test")).rejects.toThrow("db down");
    expect(sendMail).not.toHaveBeenCalled();
  });
});

describe("sendVerificationEmail", () => {
  it("issues a verify token and mails a verification link", async () => {
    issueToken.mockResolvedValue("t1");
    await sendVerificationEmail("c@d.test");
    expect(issueToken).toHaveBeenCalledWith("verify", "c@d.test");
    const msg = sendMail.mock.calls[0][0];
    expect(msg.to).toBe("c@d.test");
    expect(msg.subject).toBe("Confirm your Cars of Ceylon email address");
    expect(msg.text).toContain("https://example.test/verify-email?token=t1");
    expect(msg.text).toContain("24 hours");
  });

  it("does not leak the recipient address in the body", async () => {
    issueToken.mockResolvedValue("t1");
    await sendVerificationEmail("c@d.test");
    expect(sendMail.mock.calls[0][0].text).not.toContain("c@d.test");
  });
});
