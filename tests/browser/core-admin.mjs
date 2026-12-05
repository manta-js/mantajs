import { chromium } from "@playwright/test";
import assert from "node:assert/strict";
import { signInAdmin } from "./admin-session.mjs";
import { mkdir, writeFile } from "node:fs/promises";
const base = process.env.BACKEND_URL || "http://127.0.0.1:9101";
assert.match(base, /^http:\/\/(localhost|127\.0\.0\.1):\d+$/);
const out = "artifacts/core-admin-reshape";
await mkdir(out + "/images", { recursive: true });
const browser = await chromium.launch();
const ctx = await browser.newContext({
  viewport: { width: 1440, height: 1100 },
  locale: "en-US",
});
const page = await ctx.newPage();
const errors = [],
  failures = [],
  shots = [];
page.on("pageerror", (e) => errors.push(e.message));
page.on("response", (r) => {
  if (r.url().includes("/admin/b2b/") && r.status() >= 500)
    failures.push({ url: new URL(r.url()).pathname, status: r.status() });
});
const snap = async (name, title, description, fullPage = false) => {
  await page
    .locator("[data-sonner-toast]")
    .first()
    .waitFor({ state: "hidden", timeout: 6000 })
    .catch(() => {});
  await page.waitForTimeout(200);
  await page.screenshot({ path: out + "/images/" + name + ".png", fullPage });
  shots.push({ name, title, description });
};
try {
  await page.goto(base + "/app");
  await signInAdmin(page, {
    email: process.env.DEMO_ADMIN_EMAIL || "demo-admin@example.test",
    password: process.env.DEMO_ADMIN_PASSWORD || "DemoAdmin!2026",
  });
  await page.goto(base + "/app/b2b");
  await page.getByRole("heading", { name: "Companies", exact: true }).waitFor();
  await page
    .getByRole("columnheader", { name: "Company", exact: true })
    .waitFor();
  await page.getByRole("row").nth(1).waitFor();
  await snap(
    "01-companies",
    "Companies",
    "A native Medusa table with company names, status, country, city, currency, employees, placed orders and creation date.",
  );
  const search = page.getByPlaceholder("Search companies");
  await search.fill("company-a");
  await page.getByRole("link", { name: "Company A", exact: true }).waitFor();
  await page
    .getByRole("link", { name: "Company B", exact: true })
    .waitFor({ state: "hidden" });
  await snap(
    "02-search",
    "Search companies",
    "Server-side search filters the company table.",
  );
  await search.fill("");
  await page.getByRole("row").nth(1).waitFor();
  await page.getByRole("link", { name: "Create company", exact: true }).click();
  await page.getByRole("dialog").waitFor();
  await snap(
    "03-create-empty",
    "Create company",
    "Full-screen native Medusa FocusModal. Company details and one billing address are entered together.",
  );
  const stamp = Date.now();
  const name = "Atelier Rivage";
  await page.locator("#company-name").fill(name);
  await page
    .locator("#company-slug")
    .fill("atelier-rivage-" + stamp.toString(36).slice(-6));
  for (const [key, value] of Object.entries({
    first_name: "Camille",
    last_name: "Martin",
    company: "Atelier Rivage",
    address_1: "12 Test Street",
    postal_code: "75011",
    city: "Paris",
  }))
    await page.locator("#billing-" + key).fill(value);
  await page.locator("#billing-country_code").click();
  await page.getByRole("option", { name: "France", exact: true }).click();
  await snap(
    "04-create-filled",
    "Company and billing details",
    "The required billing address is part of creation; shipping addresses are a separate collection.",
  );
  await page
    .getByRole("button", { name: "Create company", exact: true })
    .click();
  await page.waitForURL(/\/app\/b2b\/bcomp_/);
  await page.getByRole("heading", { name, exact: true }).waitFor();
  const companyUrl = page.url();
  const companyId = new URL(companyUrl).pathname.split("/").at(-1);
  await page.getByRole("heading", { name: "Employees", exact: true }).waitFor();
  await page.getByText("12 Test Street", { exact: true }).waitFor();
  await snap(
    "05-company-detail",
    "Company detail",
    "A dedicated company page with Employees, Shipping addresses, Orders and a single Billing address.",
  );
  await page.reload();
  await page.getByRole("heading", { name, exact: true }).waitFor();
  await page
    .getByRole("button", { name: "Edit billing address", exact: true })
    .click();
  await page.getByRole("dialog").waitFor();
  await page.locator("#edit-address-address_1").fill("14 Test Street");
  await snap(
    "06-edit-billing",
    "Edit billing address",
    "A native Drawer updates the existing billing address, rather than adding another.",
  );
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await page.getByRole("dialog").waitFor({ state: "hidden" });
  await page.getByText("14 Test Street", { exact: true }).waitFor();
  await page
    .getByRole("button", { name: "Add employees", exact: true })
    .click();
  await page.getByPlaceholder("Search customers").fill("alice@example.test");
  const employeeRow = page
    .getByRole("row")
    .filter({ hasText: "alice@example.test" });
  await employeeRow.getByRole("button", { name: "Add", exact: true }).click();
  await page.getByRole("dialog").waitFor({ state: "hidden" });
  await page.getByText("alice@example.test", { exact: true }).waitFor();
  await snap(
    "07-employee-added",
    "Employees",
    "An existing Medusa Customer is authorized to purchase for the company.",
  );
  assert.equal(await page.getByRole("button", { name: "Assign representative", exact: true }).count(), 0);
  assert.equal(await page.getByText("Sales representatives", { exact: true }).count(), 0);
  await snap("08-company-team", "Company buyers", "Company membership uses Customers; there is no informative merchant assignment card.");
  await page.getByRole("button", { name: "Add address", exact: true }).click();
  for (const [key, value] of Object.entries({
    label: "Paris boutique",
    first_name: "Camille",
    last_name: "Martin",
    address_1: "24 Test Avenue",
    postal_code: "75012",
    city: "Paris",
  }))
    await page.locator("#edit-address-" + key).fill(value);
  await page.locator("#edit-address-country_code").click();
  await page.getByRole("option", { name: "France", exact: true }).click();
  await snap(
    "09-add-shipping",
    "Add a shipping address",
    "Delivery locations are added independently of the billing address, using the native country selector.",
  );
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await page.getByRole("dialog").waitFor({ state: "hidden" });
  await page.getByText("Paris boutique", { exact: true }).waitFor();
  // Open the address row action menu and edit a stored record, proving metadata is not posted as address fields.
  const addressRow = page
    .getByRole("row")
    .filter({ hasText: "Paris boutique" });
  await addressRow.getByRole("button").click();
  await page
    .getByRole("menuitem", { name: "Edit address", exact: true })
    .click();
  await page.locator("#edit-address-city").fill("Lyon");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await page.getByRole("dialog").waitFor({ state: "hidden" });
  await page
    .getByRole("row")
    .filter({ hasText: "Paris boutique" })
    .filter({ hasText: "Lyon" })
    .waitFor();
  await snap(
    "10-shipping-saved",
    "Shipping addresses",
    "The company owns its delivery locations. Adding and editing leave the single billing address unchanged.",
  );
  // General company actions are native ActionMenu, not an always-visible form.
  await page
    .getByRole("heading", { name, exact: true })
    .locator("..")
    .locator("..")
    .getByRole("button")
    .click();
  await page
    .getByRole("menuitem", { name: "Edit company", exact: true })
    .click();
  await page.locator("#edit-company-name").fill(name + " Studio");
  await snap(
    "11-edit-company",
    "Edit company",
    "A native Drawer edits company identity and currency.",
  );
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await page.getByRole("dialog").waitFor({ state: "hidden" });
  await page
    .getByRole("heading", { name: name + " Studio", exact: true })
    .waitFor();
  const empRow = page
    .getByRole("row")
    .filter({ hasText: "alice@example.test" });
  await empRow.getByRole("button").click();
  await page
    .getByRole("menuitem", { name: "Remove employee", exact: true })
    .click();
  await page.getByRole("alertdialog").waitFor();
  await snap(
    "12-remove-confirmation",
    "Remove an employee",
    "Native confirmation explains that this company access will be removed while the personal account and other companies remain.",
  );
  await page.getByRole("button", { name: "Remove", exact: true }).click();
  await page.getByRole("alertdialog").waitFor({ state: "hidden" });
  await page.getByText("No employees yet", { exact: true }).waitFor();
  await page
    .getByRole("heading", { name: name + " Studio", exact: true })
    .locator("..")
    .locator("..")
    .getByRole("button")
    .click();
  await page
    .getByRole("menuitem", { name: "Suspend company", exact: true })
    .click();
  await page.getByRole("button", { name: "Suspend", exact: true }).click();
  await page.getByRole("alertdialog").waitFor({ state: "hidden" });
  await page.getByText("Suspended", { exact: true }).waitFor();
  await snap(
    "13-suspended",
    "Suspend a company",
    "A confirmed action suspends the company; the status is visible on its detail page and in the list.",
  );
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(() => scrollTo(0, 0));
  await snap(
    "14-mobile-detail",
    "Company detail on mobile",
    "The native company sections stack on a 390-pixel viewport.",
  );
  const mobile = await page.evaluate(() => ({
    width: innerWidth,
    scroll: document.documentElement.scrollWidth,
  }));
  assert.equal(mobile.width, mobile.scroll);
  await page.getByRole("link", { name: "Companies", exact: true }).click();
  await page.getByRole("heading", { name: "Companies", exact: true }).waitFor();
  await snap(
    "15-mobile-list",
    "Companies on mobile",
    "The data table keeps its native horizontal scroll inside the table, without overflowing the page.",
  );
  const mobileList = await page.evaluate(() => ({
    width: innerWidth,
    scroll: document.documentElement.scrollWidth,
  }));
  assert.equal(mobileList.width, mobileList.scroll);
  await page.setViewportSize({ width: 1440, height: 1100 });
  const filteredResponse = page.waitForResponse(
    (r) =>
      new URL(r.url()).pathname === "/admin/b2b/companies" &&
      new URL(r.url()).searchParams.get("q") === "Atelier Rivage",
  );
  await page.getByPlaceholder("Search companies").fill("Atelier Rivage");
  await filteredResponse;
  await page.locator('a[href$="/' + companyId + '"]').waitFor();
  const tableContainer = page
    .getByRole("heading", { name: "Companies", exact: true })
    .locator("..")
    .locator("..")
    .locator("..");
  await tableContainer.locator('button[aria-haspopup="menu"]').first().click();
  await page.getByRole("menuitem", { name: "Status", exact: true }).click();
  await page.getByRole("listitem").filter({ hasText: "Suspended" }).click();
  await page.keyboard.press("Escape");
  await page.locator('a[href$="/' + companyId + '"]').waitFor();
  await snap(
    "16-status-filter",
    "Filter by status",
    "The native status filter narrows the company list to suspended companies.",
  );
  await page.locator('a[href$="/' + companyId + '"]').click();
  await page
    .getByRole("heading", { name: name + " Studio", exact: true })
    .waitFor();
  const storedShipping = page
    .getByRole("row")
    .filter({ hasText: "Paris boutique" });
  await storedShipping.getByRole("button").click();
  await page
    .getByRole("menuitem", { name: "Delete address", exact: true })
    .click();
  await page.getByRole("alertdialog").waitFor();
  await snap(
    "17-delete-shipping",
    "Delete a shipping address",
    "Deleting a delivery location is confirmed separately and leaves the billing address intact.",
  );
  await page.getByRole("button", { name: "Remove", exact: true }).click();
  await page.getByRole("alertdialog").waitFor({ state: "hidden" });
  await page.getByText("No shipping addresses yet", { exact: true }).waitFor();
  await page.getByText("14 Test Street", { exact: true }).waitFor();
  await page
    .getByRole("heading", { name: "Orders", exact: true })
    .scrollIntoViewIfNeeded();
  await snap(
    "18-orders",
    "Company orders",
    "Orders belong to the company and link to native Medusa order detail. A company without orders has a native empty state.",
  );
  const config = await (await ctx.request.get(base + "/demo/config")).json();
  await page.goto(base + "/app/b2b/" + config.company_ids.A);
  await page.getByRole("heading", { name: "Company A", exact: true }).waitFor();
  await page
    .getByRole("heading", { name: "Orders", exact: true })
    .scrollIntoViewIfNeeded();
  await page.getByRole("link", { name: /^#/ }).first().waitFor();
  await snap(
    "19-existing-orders",
    "Native order history",
    "Existing company orders appear in a paginated table with native totals, status and links to Medusa’s order detail.",
  );
  assert.deepEqual(errors, []);
  assert.deepEqual(failures, []);
  await writeFile(
    out + "/browser-result.json",
    JSON.stringify(
      {
        shots,
        errors,
        failures,
        mobile,
        mobileList,
        companyUrl,
        companyId,
        companyName: name + " Studio",
        captured_at: new Date().toISOString(),
      },
      null,
      2,
    ),
  );
  console.log(
    JSON.stringify({
      captures: shots.length,
      errors,
      failures,
      mobile,
      mobileList,
      companyId,
    }),
  );
} catch (e) {
  await page.screenshot({ path: out + "/browser-failure.png", fullPage: true });
  await writeFile(
    out + "/browser-failure.json",
    JSON.stringify(
      {
        message: e.message,
        path: new URL(page.url()).pathname,
        body: await page.locator("body").innerText(),
        errors,
        failures,
      },
      null,
      2,
    ),
  );
  console.error(e);
  console.log(
    "Visible text:",
    (await page.locator("body").innerText()).slice(0, 3000),
  );
  process.exitCode = 1;
} finally {
  await browser.close();
}
