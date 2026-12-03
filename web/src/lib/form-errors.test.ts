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

