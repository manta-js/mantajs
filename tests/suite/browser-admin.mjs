import assert from "node:assert/strict";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";
const [fixturePath, evidencePath] = process.argv.slice(2);
assert.ok(
  fixturePath && evidencePath,
  "Usage: browser-admin.mjs fixture.json evidence-directory",
);
const fixture = JSON.parse(readFileSync(fixturePath, "utf8"));
const base = process.env.SUITE_BASE_URL || "http://127.0.0.1:9978";
assert.ok(
  ["127.0.0.1", "localhost"].includes(new URL(base).hostname),
  "Synthetic loopback target required",
);
const require = createRequire(
  process.env.SUITE_PLAYWRIGHT_PACKAGE || import.meta.url,
);
const { chromium } = require("@playwright/test");
assert.ok(
  process.env.SUITE_CHROMIUM,
  "Explicit installed Chromium required; no browser download",
);
mkdirSync(evidencePath, { recursive: true });
const receipt = {
  started_at: new Date().toISOString(),
  recipe: process.env.SUITE_RECIPE || "suite-native-admin",
  candidate_manifest: process.env.SUITE_ARCHIVE_MANIFEST || null,
  status: "running",
  scenarios: [],
  errors: [],
};
const save = () =>
  writeFileSync(
    resolve(evidencePath, "BROWSER.json"),
    JSON.stringify(receipt, null, 2),
  );
save();
const browser = await chromium.launch({
  executablePath: process.env.SUITE_CHROMIUM,
  headless: true,
  args: ["--no-sandbox"],
});
try {
  for (const [device, viewport] of [
    ["desktop", { width: 1440, height: 1000 }],
    ["mobile", { width: 390, height: 844 }],
  ]) {
    const context = await browser.newContext({
      viewport,
      acceptDownloads: true,
    });
    const page = await context.newPage();
    page.setDefaultTimeout(20000);
    page.on("pageerror", (error) => {
      receipt.errors.push({ device, message: error.message });
      save();
    });
    await page.goto(base + "/app/login");
    await page.locator('input[name="email"]').fill(fixture.merchant.email);
    await page
      .locator('input[type="password"]')
      .fill(fixture.merchant.password);
    await page
      .getByRole("button", { name: /continue|log in|sign in/i })
      .click();
    await page.waitForURL((url) => !url.pathname.endsWith("/login"), {
      timeout: 30000,
    });
    await page.waitForLoadState("networkidle");
    await page.screenshot({
      path: resolve(evidencePath, `${device}-after-login.png`),
      fullPage: true,
    });
    assert.equal(
      (await context.request.get(base + "/admin/users/me")).status(),
      200,
      "Authenticated native Admin session required",
    );
    receipt.scenarios.push({
      name: `${device}: native login`,
      status: "passed",
    });
    save();
    for (const [route, heading] of [
      ["b2b/carts", "Carts"],
      ["b2b/draft-orders", "Draft Orders"],
      ["b2b/sales-proposals", "Sales proposals"],
      ["b2b/quote-requests", "Quote requests"],
      ["manta-documents", "Documents"],
      ["purchase-rules", "Purchase rules"],
      ["b2b/companies", "Companies"],
      ["b2b/price-lists", "Price Lists"],
      ["b2b/promotions", "Promotions"],
    ]) {
      const scenario = `${device}: ${route}`;
      try {
        await page.goto(base + "/app/" + route);
        await Promise.race([
          page
            .getByRole("heading", {
              name: new RegExp("^" + heading + "$", "i"),
            })
            .first()
            .waitFor(),
          page
            .getByText(
              "An unexpected error occurred while rendering this page.",
              { exact: true },
            )
            .waitFor()
            .then(async () => {
              throw new Error(
                "Admin ErrorBoundary: " +
                  (await page.locator("body").innerText()),
              );
            }),
        ]);
        await page.waitForLoadState("networkidle");
        assert.equal(
          await page.getByRole("alert").count(),
          0,
          "Visible application alert",
        );
        if (device === "desktop" && route === "purchase-rules") {
          const amount = page.locator("#rule-amount");
          await amount.waitFor();
          const previous = await amount.inputValue();
          const reason = `Synthetic browser minimum ${Date.now()}`;
          await amount.fill("23");
          await page.getByLabel("Reason for this change").fill(reason);
          const saved = page.waitForResponse(
            (response) =>
              response.url().endsWith("/admin/b2b/purchase-rules") &&
              response.request().method() === "POST",
          );
          await page
            .getByRole("button", { name: "Save minimum", exact: true })
            .click();
          assert.equal((await saved).status(), 200);
          await page.getByText(reason, { exact: true }).waitFor();
          await page.reload();
          await page.locator("#rule-amount").waitFor();
          assert.equal(await page.locator("#rule-amount").inputValue(), "23");
          await page.locator("#rule-amount").fill(previous);
          await page
            .getByLabel("Reason for this change")
            .fill(reason + " restore");
          const restored = page.waitForResponse(
            (response) =>
              response.url().endsWith("/admin/b2b/purchase-rules") &&
              response.request().method() === "POST",
          );
          await page
            .getByRole("button", { name: "Save minimum", exact: true })
            .click();
          assert.equal((await restored).status(), 200);
          await page.getByText(reason + " restore", { exact: true }).waitFor();
          receipt.scenarios.push({
            name: "desktop: minimum saved, persisted and restored through UI",
            status: "passed",
          });
        }
        await page.screenshot({
          path: resolve(
            evidencePath,
            `${device}-${route.replaceAll("/", "-")}.png`,
          ),
          fullPage: true,
        });
        receipt.scenarios.push({ name: scenario, status: "passed" });
      } catch (error) {
        receipt.scenarios.push({
          name: scenario,
          status: "failed",
          error: error.message,
        });
        await page.screenshot({
          path: resolve(
            evidencePath,
            `${device}-${route.replaceAll("/", "-")}-FAILED.png`,
          ),
          fullPage: true,
        });
      }
      save();
    }
    await context.close();
  }
  assert.equal(
    receipt.scenarios.filter((s) => s.status === "failed").length,
    0,
    "Admin routes must render real data",
  );
  assert.equal(receipt.errors.length, 0, "No uncaught page errors");
  receipt.status = "passed";
} catch (error) {
  receipt.status = "failed";
  receipt.failure = error.message;
  throw error;
} finally {
  receipt.finished_at = new Date().toISOString();
  save();
  await browser.close();
}
