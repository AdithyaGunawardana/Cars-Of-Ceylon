import { validateEventDraft } from "./event-form";

const draft = { type: "NOTE", title: "Serviced", details: "", sourceUrl: "" };

describe("validateEventDraft", () => {
  it("accepts a minimal draft and the boundaries", () => {
    expect(validateEventDraft(draft)).toBeNull();
    expect(validateEventDraft({ ...draft, title: "ab" })).toBeNull();
    expect(validateEventDraft({ ...draft, title: "x".repeat(140), details: "y".repeat(5000) })).toBeNull();
  });

  it("rejects titles outside 2-140 (after trim) and long details", () => {
    expect(validateEventDraft({ ...draft, title: " a " })).toMatch(/Title/);
    expect(validateEventDraft({ ...draft, title: "x".repeat(141) })).toMatch(/Title/);
    expect(validateEventDraft({ ...draft, details: "y".repeat(5001) })).toMatch(/Details/);
  });

  it("requires an http(s) source link when one is given", () => {
    expect(validateEventDraft({ ...draft, sourceUrl: "https://example.com/a" })).toBeNull();
    expect(validateEventDraft({ ...draft, sourceUrl: "javascript:alert(1)" })).toMatch(/Source link/);
    expect(validateEventDraft({ ...draft, sourceUrl: "ftp://example.com" })).toMatch(/Source link/);
  });

  it("rejects a source link over 500 characters and accepts exactly 500", () => {
    const url = (n: number) => `https://e.com/${"a".repeat(n - "https://e.com/".length)}`;
    expect(validateEventDraft({ ...draft, sourceUrl: url(500) })).toBeNull();
    expect(validateEventDraft({ ...draft, sourceUrl: url(501) })).toMatch(/500/);
  });
});
