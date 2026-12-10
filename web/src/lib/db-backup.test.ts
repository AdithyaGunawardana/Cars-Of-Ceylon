import { describe, expect, it } from "vitest";
import { mkdtempSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DUMP_FILE_MODE, backupFileName, checkDbNameMatch, parseArgs, parseDbUrl, parseDumpDbName, redactUrl, urlHasPassword } from "../../scripts/db-backup-lib.mjs";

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

describe("urlHasPassword and --url tracking", () => {
  it("detects a password without returning it", () => {
    expect(urlHasPassword("postgresql://u:s3cret@h/db")).toBe(true);
    expect(urlHasPassword("postgresql://u@h/db")).toBe(false);
    expect(urlHasPassword("not a url")).toBe(false);
  });
  it("marks urlFromFlag only for --url, not DATABASE_URL", () => {
    expect(parseArgs(["--url", "postgres://a:b@c/d"]).urlFromFlag).toBe(true);
    expect(parseArgs([], { DATABASE_URL: "postgres://a:b@c/d" }).urlFromFlag).toBe(false);
  });
});

describe("parseDumpDbName and checkDbNameMatch", () => {
  const header = ";\n; Archive created at 2026-12-03\n;     dbname: cars_of_ceylon_test\n;     TOC Entries: 12\n";
  it("reads dbname from the pg_restore --list header", () => {
    expect(parseDumpDbName(header)).toBe("cars_of_ceylon_test");
    expect(parseDumpDbName("; no header here")).toBeNull();
  });
  it("accepts a match", () => {
    expect(checkDbNameMatch("a", "a").ok).toBe(true);
  });
  it("refuses a mismatch, naming both databases, unless overridden", () => {
    const r = checkDbNameMatch("prod", "scratch");
    expect(r.ok).toBe(false);
    expect(r.message).toContain("prod");
    expect(r.message).toContain("scratch");
    expect(checkDbNameMatch("prod", "scratch", true).ok).toBe(true);
  });
  it("refuses an unreadable header unless overridden", () => {
    expect(checkDbNameMatch(null, "x").ok).toBe(false);
    expect(checkDbNameMatch(null, "x", true).ok).toBe(true);
  });
});

describe("dump file mode", () => {
  it("is owner-only", () => {
    expect(DUMP_FILE_MODE).toBe(0o600);
  });
  it.skipIf(process.platform === "win32")("createWriteStream with the mode yields a 0600 file", async () => {
    const { createWriteStream } = await import("node:fs");
    const dir = mkdtempSync(join(tmpdir(), "coc-dump-"));
    const f = join(dir, "x.dump");
    await new Promise<void>((res) => createWriteStream(f, { mode: DUMP_FILE_MODE }).end("x", () => res()));
    expect(statSync(f).mode & 0o777).toBe(0o600);
    rmSync(dir, { recursive: true });
  });
});
