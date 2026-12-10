import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// Form-level errors must be announced and linked to their inputs.
describe("form error association", () => {
  for (const page of ["login", "register"]) {
    it(`${page}: error is an alert referenced by inputs via aria-describedby`, () => {
      const src = readFileSync(path.resolve(__dirname, `../app/${page}/page.tsx`), "utf8");
      expect(src).toMatch(/<p id="form-error" role="alert"/);
      const inputs = [...src.matchAll(/<input\b[^>]*?\/?>/g)].map((m) => m[0]);
      expect(inputs.length).toBeGreaterThan(0);
      for (const input of inputs) {
        expect(input).toContain('aria-describedby={error ? "form-error" : undefined}');
        expect(input).toContain("aria-invalid={error ? true : undefined}");
      }
    });
  }
});


// Remaining forms: error element has an id + role=alert and the inputs point at it.
describe("form error association (remaining forms)", () => {
  const read = (rel: string) => readFileSync(path.resolve(__dirname, rel), "utf8");
  const controls = (src: string) => [...src.matchAll(/<(?:input|select|textarea)\b[^>]*?\/?>/g)].map((m) => m[0]);

  for (const [name, rel, id] of [
    ["forgot-password", "../app/forgot-password/page.tsx", "form-error"],
    ["reset-password", "../app/reset-password/page.tsx", "form-error"],
    ["event-create-form", "../components/event-create-form.tsx", "event-form-error"],
  ] as const) {
    it(`${name}: alert has id and every control is linked`, () => {
      const src = read(rel);
      expect(src).toContain(`<p id="${id}" role="alert"`);
      const list = controls(src);
      expect(list.length).toBeGreaterThan(0);
      for (const c of list) {
        expect(c).toContain(`aria-describedby={error ? "${id}" : undefined}`);
        expect(c).toContain("aria-invalid={error ? true : undefined}");
      }
    });
  }

  it("vehicles/new: controls are linked to the error banner", () => {
    const src = read("../app/vehicles/new/page.tsx");
    expect(src).toContain('<p id="form-error" role="alert"');
    const list = controls(src).filter((c) => /name="(uniqueIdentifier|licensePlate|manufacturer|model|year|description)"/.test(c));
    expect(list).toHaveLength(6);
    for (const c of list) expect(c).toContain('aria-describedby={errorMessage ? "form-error" : undefined}');
  });

  it("account-settings-form: error notices are alerts with ids", () => {
    const src = read("../components/account-settings-form.tsx");
    expect(src).toContain('role={notice.kind === "error" ? "alert" : "status"}');
    for (const id of ["profile-error", "avatar-error", "password-error"]) {
      expect(src).toContain(`notice={${id.split("-")[0]}Notice} id="${id}"`);
      expect(src).toContain(`"${id}"`);
    }
  });

  it("reports board error is an alert", () => {
    expect(read("../components/moderation-reports-board.tsx")).toMatch(/\{error \? <p role="alert"/);
  });
});
