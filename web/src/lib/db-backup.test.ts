import { describe, expect, it } from "vitest";
import { backupFileName, parseArgs, parseDbUrl, redactUrl } from "../../scripts/db-backup-lib.mjs";

describe("parseArgs", () => {
  it("defaults url from env and dir to backups", () => {
    const o = parseArgs([], { DATABASE_URL: "postgresql://u:p@h/db" });
    expect(o.url).toBe("postgresql://u:p@h/db");
    expect(o.dir).toBe("backups");
    expect(o.force).toBe(false);
  });
  it("parses flags, = form and positional file", () => {
    const o = parseArgs(["x.dump", "--url=postgres://a:b@c/d", "--dir", "out", "--force", "--docker", "coc_db"]);
    expect(o).toMatchObject({ file: "x.dump", url: "postgres://a:b@c/d", dir: "out", force: true, docker: "coc_db" });
  });
  it("rejects unknown and valueless flags without leaking", () => {
    expect(() => parseArgs(["--bogus"])).toThrow(/Unknown/);
    expect(() => parseArgs(["--dir"])).toThrow(/needs a value/);
  });
});

describe("parseDbUrl", () => {
  it("extracts parts and decodes the password", () => {
    expect(parseDbUrl("postgresql://me:p%40ss@db.example:6543/shop")).toEqual({
      host: "db.example", port: "6543", user: "me", password: "p@ss", database: "shop",
    });
  });
  it("does not echo a bad URL", () => {
    expect(() => parseDbUrl("nope")).toThrow("value not shown");
    expect(() => parseDbUrl("mysql://a:b@c/d")).toThrow(/postgres/);
  });
});

describe("backupFileName", () => {
  it("is timestamped in UTC and sanitised", () => {
    expect(backupFileName("cars_of_ceylon", new Date("2026-12-03T05:01:09Z"))).toBe("cars_of_ceylon-20261203-050109Z.dump");
    expect(backupFileName("a/b c", new Date("2026-01-02T03:04:05Z"))).toBe("a_b_c-20260102-030405Z.dump");
  });
});

describe("redactUrl", () => {
  it("hides passwords in connection strings inside messages", () => {
    const out = redactUrl("failed for postgresql://postgres:s3cret@localhost:5432/x here");
    expect(out).not.toContain("s3cret");
    expect(out).toContain("postgresql://postgres:***@localhost:5432/x");
  });
});
