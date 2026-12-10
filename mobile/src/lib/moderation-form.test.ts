import { MODERATION_REASON_MAX, MODERATION_REASON_MIN, validateModerationReason } from "./moderation-form";

describe("validateModerationReason", () => {
  it("accepts the 3 and 1000 character boundaries (trimmed)", () => {
    expect(validateModerationReason("abc", true)).toBeNull();
    expect(validateModerationReason("  abc  ", true)).toBeNull();
    expect(validateModerationReason("x".repeat(MODERATION_REASON_MAX), true)).toBeNull();
  });

  it("rejects too short and too long", () => {
    expect(validateModerationReason("ab", true)).not.toBeNull();
    expect(validateModerationReason("  ab  ", true)).not.toBeNull();
    expect(validateModerationReason("", true)).not.toBeNull();
    expect(validateModerationReason("x".repeat(MODERATION_REASON_MAX + 1), true)).not.toBeNull();
    expect(MODERATION_REASON_MIN).toBe(3);
  });

  it("allows a blank optional reason but still limits a given one", () => {
    expect(validateModerationReason("   ", false)).toBeNull();
    expect(validateModerationReason("ab", false)).not.toBeNull();
    expect(validateModerationReason("x".repeat(1001), false)).not.toBeNull();
  });
});
