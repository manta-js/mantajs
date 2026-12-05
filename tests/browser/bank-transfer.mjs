import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium } from "@playwright/test";
const backend = "http://127.0.0.1:9101",
  storefront = "http://127.0.0.1:8101";
const config = await (await fetch(backend + "/demo/config")).json();
let token;
async function api(
  path,
  body,
  auth = token,
  method = body === undefined ? "GET" : "POST",
) {
  const response = await fetch(backend + path, {
    method,
    headers: {
      "content-type": "application/json",
      "x-publishable-api-key": config.publishable_key,
      ...(auth ? { authorization: `Bearer ${auth}` } : {}),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const data = response.status === 204 ? {} : await response.json();
  assert.ok(
    response.ok,
    `${path}: ${response.status} ${JSON.stringify(data).slice(0, 400)}`,
  );
  return data;
}
token = (
  await api("/auth/user/emailpass", {
    email: "demo-admin@example.test",
    password: "DemoAdmin!2026",
  })
).token;
const original = (await api("/admin/b2b/bank-transfer-settings"))
  .bank_transfer_settings;
const stamp = Date.now().toString(36),
  name = `Bank browser ${stamp}`;
const company = (
  await api("/admin/b2b/companies", {
    name,
    slug: `bank-browser-${stamp}`,
    currency_code: "eur",
  })
).company;
const base = `/admin/b2b/companies/${company.id}`;
const alice = (await api("/auth/customer/emailpass", config.alice)).token;
const customer = (await api("/store/customers/me", undefined, alice)).customer;
await api(`${base}/buyers`, { customer_id: customer.id });
const address = {
  label: "Paris",
  first_name: "Alice",
  last_name: "Demo",
  company: name,
  address_1: "12 rue des Ateliers",
  city: "Paris",
  postal_code: "75002",
  country_code: "fr",
};
const shipping = (
  await api(`${base}/addresses`, { ...address, kind: "shipping" })
).address;
await api(`${base}/addresses`, { ...address, kind: "billing" });
await api(`${base}/payment-options`, {
  methods: [
    {
      code: "bank_transfer",
      label: "Virement bancaire",
      provider_id: "pp_bank-transfer_bank",
      kind: "deferred",
    },
  ],
});
const f = config.proposition_demo;
const draft = (
  await api(`${base}/quotes`, {
    customer_id: customer.id,
    region_id: f.region_id,
    sales_channel_id: f.sales_channel_id,
    shipping_address_id: shipping.id,
    items: [{ variant_id: f.variant_id, quantity: 1 }],
    shipping_option_id: f.weight_shipping_option_id,
  })
).quote;
await api(`${base}/quotes/${draft.id}/publish`, { revision: draft.revision });
const browser = await chromium.launch();
const merchant = await browser.newContext({
    viewport: { width: 1440, height: 1100 },
  }),
  buyer = await browser.newContext({ viewport: { width: 1440, height: 1100 } });
const admin = await merchant.newPage(),
  shop = await buyer.newPage();
for (const page of [admin, shop]) page.setDefaultTimeout(20000);
const errors = [];
for (const page of [admin, shop])
  page.on("pageerror", (e) => errors.push(e.message));
const ready = () =>
  shop.waitForFunction(() => {
    const e = document.querySelector("#context");
    return e && !e.disabled;
  });
await mkdir("artifacts/browser", { recursive: true });
try {
  await admin.goto(backend + "/app");
  await admin
    .getByPlaceholder("Email", { exact: true })
    .fill("demo-admin@example.test");
  await admin
    .getByPlaceholder("Password", { exact: true })
    .fill("DemoAdmin!2026");
  await admin
    .getByRole("button", { name: "Continue with Email", exact: true })
    .click();
  await admin.waitForURL((url) => !url.pathname.endsWith("/login"));
  await admin.goto(backend + "/app/settings/company-bank-policy");
  await admin.locator("#bank-transfer-enabled").check();
  await admin.locator("#bank-transfer-proof-required").check();
  await admin.locator("#bank-transfer-acceptance").selectOption("merchant");
  await admin.locator("#bank-transfer-release").selectOption("accepted");
  await admin
    .locator("#bank-transfer-instructions")
    .fill(
      "Compte de démonstration FR TEST. Référence : numéro de commande. Aucun transfert réel.",
    );
  await admin
    .getByRole("button", { name: "Save settings", exact: true })
    .click();
  await admin
    .getByRole("status")
    .filter({ hasText: "Bank transfer settings saved" })
    .waitFor();
  await admin.screenshot({
    path: "artifacts/browser/bank-settings.png",
    fullPage: true,
  });
  await shop.goto(storefront);
  await ready();
  await shop.getByRole("button", { name: "Se connecter", exact: true }).click();
  await ready();
  await shop.locator("#context").selectOption(company.id);
  await ready();
  await shop.locator(`[data-proposition="${draft.id}"]`).click();
  await shop.locator("#proposition-payment").selectOption("bank_transfer");
  const confirm = shop.locator('#proposition-confirm button[type="submit"]');
  assert.ok(
    await confirm.isDisabled(),
    "Required proof blocks client confirmation",
  );
  await shop
    .locator("[data-bank-transfer]")
    .getByText(/Compte de démonstration FR TEST/)
    .waitFor();
  const pdf = Buffer.from("%PDF-1.4\n% Synthetic bank proof only\n%%EOF\n");
  await shop.locator("#bank-proof-file").setInputFiles({
    name: "preuve-alice.pdf",
    mimeType: "application/pdf",
    buffer: pdf,
  });
  await shop.locator("#bank-proof-upload").click();
  await ready();
  await shop
    .locator("[data-bank-transfer]")
    .getByText(/preuve-alice.pdf/)
    .waitFor();
  assert.equal(await confirm.isDisabled(), false);
  const downloadPromise = shop.waitForEvent("download");
  await shop.locator("[data-bank-proof-download]").click();
  const download = await downloadPromise;
  assert.equal(download.suggestedFilename(), "preuve-alice.pdf");
  await ready();
  await confirm.click();
  await ready();
  await shop
    .locator("[data-proposition-status]")
    .filter({ hasText: "Commande en attente de validation" })
    .waitFor();
  const view = (await api(`${base}/quotes/${draft.id}`)).quote;
  assert.equal(
    view.payment_schedule.totals.paid,
    0,
    "Proof is never a received payment",
  );
  assert.equal(view.bank_transfer_state.accepted, false);
  assert.equal(view.bank_transfer_state.preparation_allowed, false);
  await shop
    .locator(`[data-proposition-id="${draft.id}"]`)
    .screenshot({ path: "artifacts/browser/bank-alice-pending-desktop.png" });
  await shop.setViewportSize({ width: 390, height: 844 });
  await shop
    .locator(`[data-proposition-id="${draft.id}"]`)
    .screenshot({ path: "artifacts/browser/bank-alice-pending-mobile.png" });
  assert.ok(
    await shop.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
    "Mobile has no horizontal overflow",
  );
  await admin.goto(backend + "/app/quotes");
  await admin.locator("#proposal-company").selectOption(company.id);
  await admin
    .getByRole("button", {
      name: new RegExp(`Quote ${draft.draft_order.display_id}\\b`),
    })
    .click();
  await admin.locator("[data-bank-transfer-panel]").waitFor();
  await admin
    .getByRole("button", {
      name: "Approve order",
      exact: true,
    })
    .click();
  await admin
    .locator("[data-bank-transfer-panel]")
    .getByText(/Preparation: allowed/)
    .waitFor();
  await shop.locator("#propositions-refresh").click();
  await ready();
  await shop
    .locator("[data-proposition-status]")
    .filter({ hasText: "Commande confirmée" })
    .waitFor();
  const approved = (await api(`${base}/quotes/${draft.id}`)).quote;
  assert.equal(approved.bank_transfer_state.accepted, true);
  assert.equal(
    approved.payment_schedule.totals.paid,
    0,
    "Merchant approval never fabricates received funds",
  );
  assert.deepEqual(errors, []);
  console.log(
    "PASS bank transfer settings, private proof, merchant validation, desktop/mobile",
  );
} finally {
  await browser.close();
  await api("/admin/b2b/bank-transfer-settings", original);
  await api(`${base}/buyers/${customer.id}`, undefined, token, "DELETE");
}
