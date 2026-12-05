import { chromium } from "@playwright/test";
import assert from "node:assert/strict";
import { readFile, mkdir, writeFile } from "node:fs/promises";
const base = process.env.BACKEND_URL || "http://127.0.0.1:9101";
assert.match(base, /^http:\/\/(localhost|127\.0\.0\.1):\d+$/);
const fixture = JSON.parse(
  await readFile("artifacts/company-directory/fixture.json", "utf8"),
);
const out = "artifacts/company-directory";
await mkdir(out + "/images", { recursive: true });
const browser = await chromium.launch();
const context = await browser.newContext({
  viewport: { width: 1440, height: 1100 },
  locale: "en-US",
});
const page = await context.newPage();
const shots = [],
  errors = [],
  failures = [];
page.on("pageerror", (e) => errors.push(e.message));
page.on("response", (r) => {
  if (r.url().includes("/admin/b2b/") && r.status() >= 500)
    failures.push(r.status());
});
const company = fixture.companies[0];
const row = () => page.locator(`a[href$="/${company.id}"]`);
async function snap(name, title, description) {
  await page.waitForTimeout(150);
  await page.screenshot({ path: `${out}/images/${name}.png` });
  shots.push({ name, title, description });
}
async function search(value) {
  const response = page.waitForResponse(
    (r) =>
      new URL(r.url()).pathname === "/admin/b2b/companies" &&
      new URL(r.url()).searchParams.get("q") === value,
  );
  await page.getByPlaceholder("Search companies").fill(value);
  await response;
  await page.waitForTimeout(150);
}
async function filter(label, value) {
  const container = page
    .getByRole("heading", { name: "Companies", exact: true })
    .locator("..")
    .locator("..")
    .locator("..");
  await container.locator('button[aria-haspopup="menu"]').first().click();
  await page.getByRole("menuitem", { name: label, exact: true }).click();
  const response = page.waitForResponse(
    (r) =>
      new URL(r.url()).pathname === "/admin/b2b/companies" &&
      r.status() === 200,
  );
  await page
    .getByRole("listitem")
    .filter({ hasText: new RegExp("^" + value + "$") })
    .click();
  await page.keyboard.press("Escape");
  await response;
  await row().waitFor();
}
try {
  await page.goto(base + "/app");
  await page
    .getByPlaceholder("Email", { exact: true })
    .fill("demo-admin@example.test");
  await page
    .getByPlaceholder("Password", { exact: true })
    .fill("DemoAdmin!2026");
  await page.getByRole("button", { name: "Continue with Email" }).click();
  await page.waitForURL((u) => !u.pathname.endsWith("/login"));
  await page.goto(base + "/app/b2b");
  await page
    .getByRole("columnheader", { name: "Country", exact: true })
    .waitFor();
  for (const name of [
    "Company",
    "Status",
    "Country",
    "City",
    "Currency",
    "Employees",
    "Orders",
    "Created",
  ])
    assert.equal(
      await page.getByRole("columnheader", { name, exact: true }).count(),
      1,
    );
  assert.equal(
    await page
      .getByRole("columnheader", { name: "Identifier", exact: true })
      .count(),
    0,
  );
  assert.equal(
    await page
      .locator('[aria-current="page"]')
      .filter({ hasText: "Companies" })
      .count(),
    1,
  );
  await search(fixture.tag);
  await row().waitFor();
  assert.equal(await page.locator("tbody tr").count(), 4);
  await snap(
    "20-directory",
    "Company directory",
    "Country, city, employees and placed orders appear in the native table. The location is the single billing address.",
  );
  await search(fixture.customer.email);
  await row().waitFor();
  assert.equal(await page.locator("tbody tr").count(), 1);
  await snap(
    "21-contact-search",
    "Find a company through an employee",
    "An employee email returns its company. Contact fields stay private to Admin search.",
  );
  await search("emraud");
  await row().waitFor();
  assert.ok((await page.locator("tbody tr").count()) >= 2);
  for (const name of await page
    .locator("tbody tr td:first-child")
    .allTextContents())
    assert.match(name, /Émeraude/);
  await snap(
    "22-typo-search",
    "Missing letters inside company names",
    "The native Medusa Search engine finds Émeraude companies from emraud after accent normalization. Name-only company fixtures also pass, without contact emails.",
  );
  await search(fixture.tag);
  await row().waitFor();
  await filter("Country", "France");
  await filter("City", "Paris");
  await filter("Currency", "EUR");
  await filter("Status", "Active");
  assert.equal(await page.locator("tbody tr").count(), 1);
  await snap(
    "23-location-filters",
    "Combine country, city, currency and status",
    "Native DataTable filters are applied by the server before pagination and counts.",
  );
  await row().click();
  await page
    .getByRole("heading", { name: company.name, exact: true })
    .waitFor();
  assert.equal(
    await page
      .locator('[aria-current="page"]')
      .filter({ hasText: company.name })
      .count(),
    1,
  );
  await page.reload();
  await page
    .getByRole("heading", { name: company.name, exact: true })
    .waitFor();
  await snap(
    "24-detail-breadcrumb",
    "Company breadcrumb",
    "The native Companies > company name breadcrumb remains available after reloading the detail page.",
  );
  await page.getByRole("link", { name: "Companies", exact: true }).click();
  await page.getByRole("heading", { name: "Companies", exact: true }).waitFor();
  await page.getByRole("link", { name: "Create company", exact: true }).click();
  await page.getByRole("dialog").waitFor();
  await snap(
    "25-create-breadcrumb",
    "Full-screen company creation",
    "The native full-screen creation flow includes the company breadcrumb and one billing address.",
  );
  await page.goto(base + "/app/b2b");
  await page.getByPlaceholder("Search companies").waitFor();
  await search("company-a");
  await page.locator(`a[href$="/${fixture.config.company_ids.A}"]`).waitFor();
  await snap(
    "27-order-count",
    "Placed order count",
    "Company A shows its full placed-order count, excluding drafts and canceled orders; the count is not limited to the first history page.",
  );
  await page.goto(base + "/app/b2b");
  await page.getByPlaceholder("Search companies").waitFor();
  await search(fixture.tag);
  await row().waitFor();
  await page.setViewportSize({ width: 390, height: 844 });
  const size = await page.evaluate(() => ({
    width: innerWidth,
    scroll: document.documentElement.scrollWidth,
  }));
  assert.equal(size.width, size.scroll);
  await snap(
    "26-mobile-directory",
    "Company directory on mobile",
    "The native table scrolls inside its container while the page stays within the mobile viewport.",
  );
  assert.deepEqual(errors, []);
  assert.deepEqual(failures, []);
  await writeFile(
    out + "/browser-result.json",
    JSON.stringify(
      { shots, errors, failures, captured_at: new Date().toISOString() },
      null,
      2,
    ),
  );
  console.log(JSON.stringify({ captures: shots.length, errors, failures }));
} catch (e) {
  await page.screenshot({ path: out + "/browser-failure.png" });
  console.error(e);
  console.log((await page.locator("body").innerText()).slice(-3000));
  process.exitCode = 1;
} finally {
  await browser.close();
}
