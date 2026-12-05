// Real HTTP + real Chromium. Requires the seeded backend and running Vite app.
// Run after resetting the demo fixture; revocation checks belong after this run.
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium } from "@playwright/test";
const backend = process.env.BACKEND_URL || "http://127.0.0.1:9101";
const storefront = process.env.STOREFRONT_URL || "http://127.0.0.1:8101";
assert.match(backend, /^http:\/\/(localhost|127\.0\.0\.1):\d+$/);
assert.match(storefront, /^http:\/\/(localhost|127\.0\.0\.1):\d+$/);
const response = await fetch(backend + "/demo/config");
assert.equal(response.status, 200, "Seeded demo backend must be available");
const config = await response.json();
const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({
  viewport: { width: 1440, height: 1100 },
});
const page = await context.newPage();
const failures = [];
page.on("pageerror", (e) => failures.push(e.message));
const ready = async (p) => {
  await p.locator("#context").waitFor();
  await p.locator("#context").waitFor({ state: "visible" });
  await p.waitForFunction(() => !document.querySelector("#context")?.disabled);
};
const select = async (p, id) => {
  await ready(p);
  await p.locator("#context").selectOption(id);
  await ready(p);
};
const add = async (p) => {
  await p.getByRole("button", { name: "Ajouter au panier" }).first().click();
  await ready(p);
};
await mkdir("artifacts/browser", { recursive: true });
try {
  await page.goto(storefront);
  await ready(page);
  await page.getByRole("button", { name: "Se connecter", exact: true }).click();
  await ready(page);
  assert.equal(
    await page.locator("#context option").count(),
    3,
    "Alice has personal + A + B",
  );
  await select(page, config.company_ids.A);
  await page.getByText("80,00", { exact: false }).first().waitFor();
  await add(page);
  const tab = await context.newPage();
  await tab.goto(storefront);
  await ready(tab);
  // A new top-level tab starts without the other tab’s sessionStorage.
  await tab.getByRole("button", { name: "Se connecter", exact: true }).click();
  await ready(tab);
  await select(tab, config.company_ids.B);
  await tab.getByText("65,00", { exact: false }).first().waitFor();
  await add(tab);
  assert.equal(
    await page.locator("#context").inputValue(),
    config.company_ids.A,
  );
  assert.equal(
    await tab.locator("#context").inputValue(),
    config.company_ids.B,
  );
  await page.screenshot({
    path: "artifacts/browser/storefront-desktop.png",
    fullPage: true,
  });
  await page.reload();
  await ready(page);
  assert.equal(
    await page.locator("#context").inputValue(),
    config.company_ids.A,
  );
  assert.equal(await page.locator("[data-quantity]").inputValue(), "1");
  await page.locator("[data-quantity]").fill("2");
  await page.locator("[data-quantity]").press("Tab");
  await ready(page);
  assert.equal(await page.locator("[data-quantity]").inputValue(), "2");
  await page
    .getByRole("button", { name: "Confirmer la commande de test" })
    .click();
  await ready(page);
  await page.getByRole("status").filter({ hasText: "enregistrée" }).waitFor();
  assert.equal(
    await tab.locator("[data-quantity]").inputValue(),
    "1",
    "B cart preserved after A checkout",
  );
  await select(page, "personal");
  await add(page);
  await page.getByRole("button", { name: "Retirer", exact: true }).click();
  await ready(page);
  await page.getByText("Votre sélection commence ici").waitFor();
  await select(tab, "personal");
  await add(tab);
  await tab
    .getByRole("button", { name: "Confirmer la commande de test" })
    .click();
  await ready(tab);
  await tab.getByRole("status").filter({ hasText: "enregistrée" }).waitFor();
  await select(page, config.company_ids.B);
  await page.setViewportSize({ width: 390, height: 844 });
  await add(page);
  await page
    .getByRole("button", { name: "Confirmer la commande de test" })
    .click();
  await ready(page);
  await page.getByRole("status").filter({ hasText: "enregistrée" }).waitFor();
  await select(page, "personal");
  await page.getByText("100,00", { exact: false }).first().waitFor();
  await page.screenshot({
    path: "artifacts/browser/storefront-mobile.png",
    fullPage: true,
  });
  assert.equal(
    await page.evaluate(
      () => document.documentElement.scrollWidth > innerWidth,
    ),
    false,
    "No mobile horizontal overflow",
  );
  assert.deepEqual(failures, []);
  console.log(
    "Browser passed: login, A/B tabs, prices, per-tab reload, quantity, A checkout, preserved B, personal remove/checkout, desktop/mobile screenshots.",
  );
} finally {
  await browser.close();
}
