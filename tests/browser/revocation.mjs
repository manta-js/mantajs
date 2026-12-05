// Real merchant browser session revokes Alice while her original token stays open.
// Local synthetic fixtures only. Run after storefront.mjs; restores fixture access first.
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium } from "@playwright/test";
await import("../../scripts/grant-demo-access.mjs");
const backend = process.env.BACKEND_URL || "http://127.0.0.1:9101";
const storefront = process.env.STOREFRONT_URL || "http://127.0.0.1:8101";
assert.match(backend, /^http:\/\/(localhost|127\.0\.0\.1):\d+$/);
assert.match(storefront, /^http:\/\/(localhost|127\.0\.0\.1):\d+$/);
const config = await (await fetch(backend + "/demo/config")).json();
const browser = await chromium.launch();
const customer = await browser.newContext({
  viewport: { width: 1440, height: 1100 },
});
const merchant = await browser.newContext({
  viewport: { width: 1440, height: 1100 },
});
const shop = await customer.newPage(),
  admin = await merchant.newPage();
const errors = [];
shop.on("pageerror", (e) => errors.push(e.message));
admin.on("pageerror", (e) => errors.push(e.message));
const ready = async () => {
  await shop.waitForFunction(() => {
    const el = document.querySelector("#context");
    return el && !el.disabled;
  });
};
const select = async (id) => {
  await shop.locator("#context").selectOption(id);
  await ready();
};
const add = async () => {
  await shop.getByRole("button", { name: "Ajouter au panier" }).first().click();
  await ready();
};
await mkdir("artifacts/browser", { recursive: true });
try {
  await shop.goto(storefront);
  await ready();
  await shop.getByRole("button", { name: "Se connecter", exact: true }).click();
  await ready();
  const originalToken = await shop.evaluate(() =>
    sessionStorage.getItem("alice-token"),
  );
  await add();
  await select(config.company_ids.B);
  await add();
  await select(config.company_ids.A);
  await add();
  const before = await shop.evaluate(() =>
    JSON.parse(sessionStorage.getItem("carts")),
  );
  assert.ok(
    before.personal &&
      before[config.company_ids.A] &&
      before[config.company_ids.B],
  );
  await admin.goto(backend + "/app");
  await admin
    .getByPlaceholder("Email", { exact: true })
    .fill("demo-admin@example.test");
  await admin
    .getByPlaceholder("Password", { exact: true })
    .fill("DemoAdmin!2026");
  await admin.getByRole("button", { name: "Continue with Email" }).click();
  await admin.waitForURL((url) => !url.pathname.endsWith("/login"), {
    timeout: 15000,
  });
  assert.ok(
    (await merchant.cookies()).some((c) => c.httpOnly),
    "Native Admin authenticated cookie exists",
  );
  await admin.goto(backend + "/app/b2b/" + config.company_ids.A);
  await admin
    .getByRole("heading", { name: "Company A", exact: true })
    .waitFor();
  await admin
    .getByRole("heading", { name: "Employees", exact: true })
    .waitFor();
  await admin.getByText("alice@example.test", { exact: true }).waitFor();
  await admin.screenshot({
    path: "artifacts/browser/admin-company-before-revoke.png",
    fullPage: true,
  });
  await admin
    .getByRole("row")
    .filter({ hasText: "alice@example.test" })
    .getByRole("button")
    .click();
  await admin
    .getByRole("menuitem", { name: "Remove employee", exact: true })
    .click();
  await admin.getByRole("alertdialog").waitFor();
  await admin.getByRole("button", { name: "Remove", exact: true }).click();
  await admin.getByRole("alertdialog").waitFor({ state: "hidden" });
  await admin.getByText("No employees yet", { exact: true }).waitFor();
  await admin.screenshot({
    path: "artifacts/browser/admin-company-revoked.png",
    fullPage: true,
  });
  // Alice retains the same browser token; refresh clears only the revoked company.
  await shop
    .getByRole("button", { name: "Actualiser les accès", exact: true })
    .click();
  await ready();
  assert.equal(await shop.locator("#context").inputValue(), "personal");
  assert.equal(await shop.locator("#context option").count(), 2);
  assert.equal(
    await shop.evaluate(() => sessionStorage.getItem("alice-token")),
    originalToken,
  );
  const after = await shop.evaluate(() =>
    JSON.parse(sessionStorage.getItem("carts")),
  );
  assert.equal(after[config.company_ids.A], undefined);
  assert.equal(after.personal, before.personal);
  assert.equal(after[config.company_ids.B], before[config.company_ids.B]);
  assert.equal(
    await shop.locator("[data-quantity]").inputValue(),
    "1",
    "Personal cart preserved after A revocation",
  );
  await shop.screenshot({
    path: "artifacts/browser/storefront-revoked-personal.png",
    fullPage: true,
  });
  await select(config.company_ids.B);
  assert.equal(
    await shop.locator("[data-quantity]").inputValue(),
    "1",
    "B cart preserved after A revocation",
  );
  await shop.getByText("65,00", { exact: false }).first().waitFor();
  await shop
    .getByRole("button", { name: "Confirmer la commande de test" })
    .click();
  await ready();
  await shop.getByRole("status").filter({ hasText: "enregistrée" }).waitFor();
  await select("personal");
  await shop
    .getByRole("button", { name: "Confirmer la commande de test" })
    .click();
  await ready();
  await shop.getByRole("status").filter({ hasText: "enregistrée" }).waitFor();
  assert.deepEqual(errors, []);
  console.log(
    "Browser passed: native Admin cookie login, Company A active buyer, merchant revoke, Alice original token unchanged, A removed, A cart cleared, personal/B carts preserved, B and personal actual checkout after revocation.",
  );
} catch (e) {
  await admin.screenshot({
    path: "artifacts/browser/admin-failure.png",
    fullPage: true,
  });
  console.error(
    "Admin page at failure:",
    await admin.locator("body").innerText(),
  );
  throw e;
} finally {
  await browser.close();
}
