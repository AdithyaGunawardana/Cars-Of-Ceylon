import { isHttpUrl } from "./format";

// Verdicts were obtained by running web's exact schema (z.string().trim().url().max(500) + /^https?:\/\//i refine,
// web/src/lib/contracts/vehicle-contracts.ts) with web's zod via a scratch node script (safeParse(...).success).
const pad = (n: number) => "https://a.co/" + "a".repeat(n - 13);

const cases: [string, string, boolean][] = [
  ["plain https", "https://example.com", true],
  ["path query fragment", "http://example.com/a?b=1#c", true],
  ["uppercase scheme and host", "HTTPS://EXAMPLE.COM", true],
  ["surrounding spaces are trimmed", "  https://example.com  ", true],
  ["https no host", "https://", false],
  ["http no host", "http://", false],
  ["space right after scheme", "https:// example.com", false],
  ["space inside host", "https://exa mple.com", false],
  ["space in path", "https://example.com/a b", true],
  ["port", "https://example.com:8080/x", true],
  ["port out of range", "https://example.com:99999", false],
  ["empty port", "https://example.com:", true],
  ["ipv6", "https://[::1]/", true],
  ["ipv6 with port", "https://[::1]:3000/", true],
  ["ipv6 invalid", "https://[zz]/", false],
  ["idn latin", "https://münchen.de/", true],
  ["idn cjk", "https://例え.jp/", true],
  ["userinfo", "https://user:pw@example.com/", true],
  ["empty userinfo", "https://@example.com", true],
  ["userinfo only no host", "https://user@", false],
  ["trailing dot host", "https://example.com./", true],
  ["single label host", "https://localhost", true],
  ["one char host", "https://a", true],
  ["ftp", "ftp://example.com", false],
  ["javascript", "javascript:alert(1)", false],
  ["no scheme", "example.com", false],
  ["scheme without slashes", "http:example.com", false],
  ["scheme one slash", "http:/example.com", false],
  ["three slashes", "https:///example.com", true],
  ["forbidden host char <", "https://exa<mple.com", false],
  ["trailing newline", "https://example.com/\n", true],
  ["newline inside host", "https://ex\nample.com", true],
  ["empty", "", false],
  ["exactly 500 chars", pad(500), true],
  ["501 chars", pad(501), false],
];

describe("isHttpUrl parity with web httpUrlSchema", () => {
  it.each(cases)("%s", (_name, input, webVerdict) => {
    expect(isHttpUrl(input)).toBe(webVerdict);
  });
});
