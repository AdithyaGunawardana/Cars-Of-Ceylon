import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    return statSync(full).isDirectory() ? walk(full) : full.endsWith(".tsx") ? [full] : [];
  });
}

// Every text-like <input>/<textarea>/<select> must have an accessible name: aria-label, or be wrapped by a <label>.
describe("form control labelling", () => {
  it("gives placeholder-only controls an aria-label", () => {
    const offenders: string[] = [];
    for (const file of walk(path.resolve(__dirname, ".."))) {
      const src = readFileSync(file, "utf8");
      for (const match of src.matchAll(/<(input|textarea)\b[^>]*?placeholder=[^>]*?\/?>/g)) {
        if (!/aria-label=/.test(match[0])) {
          const before = src.slice(0, match.index);
          const lastOpen = before.lastIndexOf("<label");
          const lastClose = before.lastIndexOf("</label>");
          if (lastOpen <= lastClose) offenders.push(path.relative(process.cwd(), file));
        }
      }
    }
    expect(offenders).toEqual([]);
  });
});
