import { expect, test, type Page } from "@playwright/test";
import { ADMIN_EMAIL, ADMIN_PASSWORD } from "../support/playwright-global-setup";

// The page CSP (src/proxy.ts) only lets scripts run that carry the per-request nonce. If Next ever renders a page
// without the nonce (for example a statically prerendered page), its scripts are blocked and the page never hydrates.

async function collectViolations(page: Page) {
  const violations: string[] = [];
  page.on("console", (message) => {
    if (/content security policy/i.test(message.text())) violations.push(message.text());
  });
  await page.addInitScript(() => {
    document.addEventListener("securitypolicyviolation", (event) => {
      console.error(`Content Security Policy violation: ${event.violatedDirective} ${event.blockedURI}`);
    });
  });
  return violations;
}

async function visit(page: Page, url: string) {
  const response = await page.goto(url);
  await page.waitForLoadState("networkidle");
  const policy = response?.headers()["content-security-policy"] ?? "";
  expect(policy, `${url} CSP`).toMatch(/script-src 'self' 'nonce-[^']+' 'strict-dynamic'/);
  // Scripts ran: the Next router is only present after the nonce-stamped bundles executed.
  expect(await page.evaluate(() => "next" in window), `${url} hydrated`).toBe(true);
}

test("public pages run their scripts under the nonce CSP without violations", async ({ page }) => {
  const violations = await collectViolations(page);
  for (const url of ["/", "/vehicles", "/login", "/register", "/forgot-password", "/does-not-exist"]) {
    await visit(page, url);
  }
  expect(violations).toEqual([]);
});

test("signed-in pages run their scripts under the nonce CSP without violations", async ({ page }) => {
  const violations = await collectViolations(page);
  await visit(page, "/login");
  await page.getByPlaceholder("Email").fill(ADMIN_EMAIL);
  await page.getByPlaceholder("Password").fill(ADMIN_PASSWORD);
  await page.getByRole("button", { name: "Sign In" }).click();
  await page.waitForURL("**/vehicles");

  for (const url of ["/vehicles/new", "/feed", "/account", "/moderation/reports", "/moderation/log"]) {
    await visit(page, url);
  }
  expect(violations).toEqual([]);
});

test("every page load gets a fresh nonce", async ({ request }) => {
  const nonceOf = async () =>
    (await request.get("/vehicles")).headers()["content-security-policy"]?.match(/'nonce-([^']+)'/)?.[1];
  const first = await nonceOf();
  const second = await nonceOf();
  expect(first).toBeTruthy();
  expect(second).toBeTruthy();
  expect(first).not.toBe(second);
});
