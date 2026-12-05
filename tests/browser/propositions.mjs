import assert from "node:assert/strict";
import { chromium } from "@playwright/test";
import { mkdir } from "node:fs/promises";
await import("../../scripts/grant-demo-access.mjs");
const base = "http://127.0.0.1:9101",
  shopUrl = "http://127.0.0.1:8101";
const f = await (await fetch(base + "/demo/config")).json();
const browser = await chromium.launch();
const merchant = await browser.newContext({
    viewport: { width: 1440, height: 1100 },
  }),
  customer = await browser.newContext({
    viewport: { width: 1440, height: 1100 },
  });
merchant.setDefaultTimeout(20000);
customer.setDefaultTimeout(20000);
const admin = await merchant.newPage(),
  shop = await customer.newPage(),
  errors = [];
for (const page of [admin, shop])
  page.on("pageerror", (e) => {
    errors.push(e.message);
    console.error("pageerror", e.message);
  });
const ready = () =>
  shop.waitForFunction(() => {
    const s = document.querySelector("#context");
    return s && !s.disabled;
  });
const adminReady = () =>
  admin.waitForFunction(() => {
    const s = document.querySelector("#proposal-company");
    return s && !s.disabled;
  });
async function action(button, path) {
  const response = admin.waitForResponse(
    (r) => r.url().includes(path) && r.request().method() === "POST",
  );
  await admin.getByRole("button", { name: button, exact: true }).click();
  const r = await response;
  assert.ok(r.ok(), (await r.text()).slice(0, 500));
  await adminReady();
  return (await r.json()).proposition;
}
const chooseShop = async (p) => {
  await shop.locator("#propositions-refresh").click();
  await ready();
  await shop.locator(`[data-proposition="${p.id}"]`).click();
  await ready();
};
await mkdir("artifacts/browser", { recursive: true });
try {
  await admin.goto(base + "/app");
  await admin
    .getByPlaceholder("Email", { exact: true })
    .fill("demo-admin@example.test");
  await admin
    .getByPlaceholder("Password", { exact: true })
    .fill("DemoAdmin!2026");
  await admin.getByRole("button", { name: "Continue with Email" }).click();
  await admin.waitForURL((u) => !u.pathname.endsWith("/login"));
  await admin.goto(base + "/app/propositions");
  await admin.getByRole("heading", { name: "Quotes", exact: true }).waitFor();
  await adminReady();
  await admin.locator("#proposal-company").selectOption(f.company_ids.A);
  await adminReady();
  await admin.getByRole("button", { name: "New quote", exact: true }).click();
  await adminReady();
  await admin
    .locator("#proposal-shipping-address")
    .selectOption(f.proposition_demo.addresses.A.fr);
  await admin
    .locator("#proposal-shipping-option")
    .selectOption(f.proposition_demo.shipping_option_id);
  await admin
    .locator("#proposal-promo-codes")
    .fill(f.proposition_demo.promo_code);
  let p = await action("Create quote", "/propositions");
  assert.equal(p.status, "draft");
  p = await action("Publish quote", "/publish");
  assert.equal(p.status, "published");
  assert.equal(
    await admin
      .getByText("Before discounts (incl. tax)", { exact: true })
      .locator("xpath=following-sibling::dd[1]")
      .textContent(),
    new Intl.NumberFormat("en-GB", {
      style: "currency",
      currency: p.draft_order.currency_code,
    }).format(p.draft_order.original_total),
  );
  await admin.screenshot({
    path: "artifacts/browser/proposition-admin-published.png",
    fullPage: true,
  });
  await shop.goto(shopUrl);
  await ready();
  await shop.getByRole("button", { name: "Se connecter", exact: true }).click();
  await ready();
  console.log("shop logged in", await shop.locator("#context").inputValue());
  await shop.locator("#context").selectOption(f.company_ids.A);
  console.log("selected A");
  await ready();
  await chooseShop(p);
  const formatMoney = (value) =>
    new Intl.NumberFormat("fr-FR", {
      style: "currency",
      currency: p.draft_order.currency_code,
    }).format(value);
  const summary = shop.locator(".proposition-detail .totals");
  for (const [label, field] of [
    ["Avant remises TTC", "original_total"],
    ["Remises TTC", "discount_total"],
    ["Dont livraison TTC", "shipping_total"],
    ["Dont TVA", "tax_total"],
  ]) {
    assert.equal(
      await summary
        .getByText(label, { exact: true })
        .locator("..")
        .locator("dd")
        .textContent(),
      formatMoney(p.draft_order[field]),
    );
  }
  assert.equal(
    Number(
      (p.draft_order.original_total - p.draft_order.discount_total).toFixed(2),
    ),
    p.draft_order.total,
    "Displayed TTC before discounts minus discounts equals the payable native total",
  );
  assert.equal(
    await shop.locator("[data-proposition-status]").textContent(),
    "À confirmer",
  );
  await shop
    .locator("#proposition-message")
    .fill("Merci de prévoir deux articles et une livraison négociée.");
  await shop
    .getByRole("button", {
      name: "Envoyer la demande de modification",
      exact: true,
    })
    .click();
  await ready();
  assert.equal(
    await shop.locator("[data-proposition-status]").textContent(),
    "Modification demandée",
  );
  await admin
    .getByRole("button", { name: "Refresh quotes", exact: true })
    .click();
  await adminReady();
  await admin
    .getByText("Merci de prévoir deux articles et une livraison négociée.", {
      exact: true,
    })
    .first()
    .waitFor();
  await admin
    .locator("[data-proposal-line]")
    .first()
    .getByLabel("Quantity", { exact: true })
    .fill("2");
  await admin.locator("#proposal-shipping-amount").fill("7");
  p = await action("Save new version", `/propositions/${p.id}`);
  assert.equal(p.revision, 2);
  p = await action("Publish quote", "/publish");
  await chooseShop(p);
  await shop.locator("#proposition-card-outcome").selectOption("declined");
  await shop
    .getByRole("button", { name: "Confirmer et payer", exact: true })
    .click();
  await ready();
  await shop.getByRole("alert").waitFor();
  assert.equal(
    await shop.locator("[data-proposition-status]").textContent(),
    "À confirmer",
  );
  await shop.locator("#proposition-card-outcome").selectOption("approved");
  await shop
    .getByRole("button", { name: "Confirmer et payer", exact: true })
    .click();
  await ready();
  await shop.locator("[data-proposition-confirmed]").waitFor();
  assert.match(
    await shop.locator("[data-proposition-confirmed]").textContent(),
    /autorisé/i,
  );
  await shop.screenshot({
    path: "artifacts/browser/proposition-alice-card.png",
    fullPage: true,
  });
  await admin.getByRole("button", { name: "New quote", exact: true }).click();
  await adminReady();
  p = await action("Create quote", "/propositions");
  p = await action("Publish quote", "/publish");
  await shop.setViewportSize({ width: 390, height: 844 });
  await chooseShop(p);
  await shop.locator("#proposition-payment").selectOption("bank_transfer");
  await shop
    .getByRole("button", {
      name: "Confirmer la commande par virement",
      exact: true,
    })
    .click();
  await ready();
  await shop.locator("[data-proposition-confirmed]").waitFor();
  assert.match(
    await shop.locator("[data-proposition-confirmed]").textContent(),
    /Virement attendu/,
  );
  assert.equal(
    await shop.evaluate(
      () => document.documentElement.scrollWidth > innerWidth,
    ),
    false,
  );
  await shop.screenshot({
    path: "artifacts/browser/proposition-alice-bank-mobile.png",
    fullPage: true,
  });
  await admin.evaluate(
    async ({ orderId, companyId }) => {
      for (const path of [
        `/admin/orders/${orderId}/cancel`,
        `/admin/b2b/companies/${companyId}/orders/${orderId}/payment-schedule/cancel`,
      ]) {
        const r = await fetch(path, {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: "{}",
        });
        if (!r.ok) throw new Error(`${path}: ${await r.text()}`);
      }
    },
    { orderId: p.draft_order_id, companyId: f.company_ids.A },
  );
  await chooseShop(p);
  assert.match(
    await shop.locator("[data-proposition-confirmed]").textContent(),
    /Commande annulée/,
  );
  assert.doesNotMatch(
    await shop.locator("[data-proposition-confirmed]").textContent(),
    /Paiement enregistré/,
  );
  await shop.screenshot({
    path: "artifacts/browser/proposition-alice-canceled.png",
    fullPage: true,
  });
  assert.deepEqual(errors, []);
  console.log(
    "PASS merchant native Admin prepare/publish; Alice request; merchant revision2; declined card stays proposal; approved card confirms; separate mobile bank awaits payment; no JS errors or overflow.",
  );
} finally {
  await shop
    .screenshot({
      path: "artifacts/browser/proposition-last-state.png",
      fullPage: true,
    })
    .catch(() => {});
  console.log("last page errors", errors);
  await browser.close();
}
