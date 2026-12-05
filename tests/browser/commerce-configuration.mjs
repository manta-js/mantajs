import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium } from "@playwright/test";

// Isolated synthetic records: this journey never changes A/B's policies or tariff.
const base = "http://127.0.0.1:9101";
const stamp = Date.now().toString(36);
const config = await (await fetch(`${base}/demo/config`)).json();
let token;
async function api(path, body, auth = token) {
  const response = await fetch(base + path, {
    method: body === undefined ? "GET" : "POST",
    headers: {
      "content-type": "application/json",
      "x-publishable-api-key": config.publishable_key,
      ...(auth ? { authorization: `Bearer ${auth}` } : {}),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const data = await response.json();
  assert.ok(
    response.ok,
    `${path}: ${response.status} ${JSON.stringify(data).slice(0, 500)}`,
  );
  return data;
}
token = (
  await api("/auth/user/emailpass", {
    email: "demo-admin@example.test",
    password: "DemoAdmin!2026",
  })
).token;
const company = (
  await api("/admin/b2b/companies", {
    name: `Browser commerce ${stamp}`,
    slug: `browser-${stamp}`,
    currency_code: "eur",
  })
).company;
const companyBase = `/admin/b2b/companies/${company.id}`;
const aliceToken = (await api("/auth/customer/emailpass", config.alice)).token;
const { customer } = await api("/store/customers/me", undefined, aliceToken);
await api(`${companyBase}/buyers`, { customer_id: customer.id });
const address = {
  label: "Paris test",
  first_name: "Alice",
  last_name: "Demo",
  company: company.name,
  address_1: "12 rue des Ateliers",
  city: "Paris",
  postal_code: "75002",
  country_code: "fr",
};
const shipping = (
  await api(`${companyBase}/addresses`, { ...address, kind: "shipping" })
).address;
await api(`${companyBase}/addresses`, { ...address, kind: "billing" });

await mkdir("artifacts/browser", { recursive: true });
const browser = await chromium.launch();
const context = await browser.newContext({
  viewport: { width: 1440, height: 1100 },
});
context.setDefaultTimeout(20000);
const admin = await context.newPage();
const errors = [];
admin.on("pageerror", (error) => errors.push(error.message));
const ready = () =>
  admin.locator('[aria-label="Loading"]').waitFor({ state: "detached" });
async function submit(button, path) {
  const response = admin.waitForResponse(
    (r) =>
      new URL(r.url()).pathname === path && r.request().method() === "POST",
  );
  await admin.getByRole("button", { name: button, exact: true }).click();
  const r = await response;
  const data = await r.json();
  assert.ok(
    r.ok(),
    `${path}: ${r.status()} ${JSON.stringify(data).slice(0, 500)}`,
  );
  return data;
}
let shop;
try {
  await admin.goto(`${base}/app`);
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

  await admin.goto(`${base}/app/weight-shipping`);
  await admin
    .getByRole("heading", { name: "Weight shipping", exact: true })
    .waitFor();
  await ready();
  await admin
    .getByLabel("Rate card name", { exact: true })
    .fill(`Browser tariff ${stamp}`);
  await admin.locator("#band-0-0-amount").fill("12");
  await admin.locator("#band-0-1-amount").fill("18");
  const created = await submit(
    "Create rate card",
    "/admin/weight-shipping/rate-cards",
  );
  await ready();
  await submit(
    "Publish and activate",
    `/admin/weight-shipping/rate-cards/${created.rate_card.id}/publish`,
  );
  await ready();
  await admin.getByText("Version 1 · Active", { exact: false }).waitFor();
  await admin.locator("#item-0").click();
  await admin.getByRole("option", { name: /Demo Canvas Bag/ }).click();
  await admin.locator("#quantity-0").fill("4");
  const calculated = await submit(
    "Calculate fees",
    "/admin/weight-shipping/calculate",
  );
  assert.equal(calculated.quote.weight_grams, 4000);
  assert.equal(calculated.quote.amount, 18);
  assert.equal(calculated.quote.country_code, "fr");
  await admin.getByRole("heading", { name: /18\.00.*excl\. tax/ }).waitFor();
  await admin.screenshot({
    path: "artifacts/browser/commerce-configuration-shipping.png",
    fullPage: true,
  });

  await admin.goto(`${base}/app/payment-terms`);
  await admin
    .getByRole("heading", { name: "Payment terms", exact: true })
    .waitFor();
  await admin
    .getByLabel("Template code", { exact: true })
    .fill(`browser_${stamp}`);
  await admin
    .getByLabel("Merchant name", { exact: true })
    .fill(`Browser 2x ${stamp}`);
  await admin
    .getByRole("button", { name: "Add installment", exact: true })
    .click();
  const second = admin.getByRole("group", {
    name: "Installment 2",
    exact: true,
  });
  await second.getByLabel(/^Reference event/).selectOption("confirmation");
  await second.getByLabel("Delay in days", { exact: true }).fill("30");
  await admin
    .getByLabel("Allowed currencies (optional)", { exact: true })
    .fill("eur");
  assert.equal(
    await admin
      .getByLabel("Template code", { exact: true })
      .locator("xpath=ancestor::form")
      .evaluate((form) => form.checkValidity()),
    true,
    "Integer installment shares must pass browser validation",
  );
  const saved = await submit(
    "Save new version",
    "/admin/b2b/payment-term-templates",
  );
  assert.equal(saved.template.terms.installments.length, 2);
  assert.deepEqual(
    saved.template.terms.installments.map((i) => i.due.days),
    [0, 30],
  );
  await admin
    .getByText(`Browser 2x ${stamp} · version 1`, { exact: true })
    .waitFor();
  await admin.screenshot({
    path: "artifacts/browser/commerce-configuration-terms.png",
    fullPage: true,
  });

  await admin.goto(`${base}/app/propositions`);
  await admin.getByRole("heading", { name: "Quotes", exact: true }).waitFor();
  await admin.waitForFunction(
    () => !document.querySelector("#proposal-company")?.disabled,
  );
  await admin.locator("#proposal-company").selectOption(company.id);
  await admin
    .getByRole("heading", { name: "Grant payment schedule", exact: true })
    .waitFor();
  await admin.locator("#agreement-template").selectOption(saved.template.id);
  await admin.locator("#agreement-code").fill("browser_2x");
  await admin.locator("#agreement-provider").selectOption("pp_demo-card_demo");
  const granted = await submit(
    "Grant to company",
    `${companyBase}/payment-options`,
  );
  const option = granted.payment_options.find((o) => o.code === "browser_2x");
  assert.equal(option.terms.template_id, saved.template.id);
  assert.equal(option.terms.installments.length, 2);
  await admin
    .getByText("Terms granted to this company.", { exact: true })
    .waitFor();
  await admin.screenshot({
    path: "artifacts/browser/commerce-configuration-company-grant.png",
    fullPage: true,
  });

  // Native weighted proposition; the UI grants above are the conditions Alice accepts.
  let p = (
    await api(`${companyBase}/propositions`, {
      customer_id: customer.id,
      region_id: config.proposition_demo.region_id,
      sales_channel_id: config.proposition_demo.sales_channel_id,
      shipping_address_id: shipping.id,
      items: [{ variant_id: config.variant_id, quantity: 4 }],
      shipping_option_id: config.proposition_demo.weight_shipping_option_id,
    })
  ).proposition;
  p = (
    await api(`${companyBase}/propositions/${p.id}/publish`, {
      revision: p.revision,
    })
  ).proposition;
  const buyerContext = await browser.newContext({
    viewport: { width: 1440, height: 1100 },
  });
  buyerContext.setDefaultTimeout(20000);
  shop = await buyerContext.newPage();
  shop.on("pageerror", (error) => errors.push(error.message));
  const shopReady = () =>
    shop.waitForFunction(() => {
      const input = document.querySelector("#context");
      return input && !input.disabled;
    });
  await shop.goto("http://127.0.0.1:8101");
  await shopReady();
  await shop.getByRole("button", { name: "Se connecter", exact: true }).click();
  await shopReady();
  await shop.locator("#context").selectOption(company.id);
  await shopReady();
  await shop.locator(`[data-proposition="${p.id}"]`).click();
  await shopReady();
  await shop.locator("#proposition-payment").selectOption("browser_2x");
  await shop.getByText("À régler maintenant :", { exact: false }).waitFor();
  const confirmationResponse = shop.waitForResponse(
    (r) =>
      r.url().endsWith(`/quotes/${p.id}/confirm`) &&
      r.request().method() === "POST",
  );
  await shop
    .getByRole("button", { name: "Confirmer et payer", exact: true })
    .click();
  const confirmation = await confirmationResponse;
  const confirmed = await confirmation.json();
  assert.ok(confirmation.ok(), JSON.stringify(confirmed));
  await shopReady();
  await shop
    .getByRole("heading", { name: "Votre échéancier", exact: true })
    .waitFor();
  assert.equal(confirmed.payment_schedule.totals.paid, 0);
  assert.equal(
    confirmed.payment_schedule.totals.authorized,
    confirmed.payment_schedule.totals.total / 2,
  );
  await shop.screenshot({
    path: "artifacts/browser/commerce-configuration-alice-authorized.png",
    fullPage: true,
  });

  // Merchant captures via the native Admin extension, then Alice sees actual received funds.
  await admin
    .getByRole("button", { name: "Refresh quotes", exact: true })
    .click();
  await admin.waitForFunction(
    () => !document.querySelector("#proposal-company")?.disabled,
  );
  await admin
    .getByRole("button", {
      name: new RegExp(`Quote ${p.draft_order.display_id}`),
    })
    .click();
  await admin
    .getByRole("heading", { name: "Payment tracking", exact: true })
    .waitFor();
  const captureResponse = admin.waitForResponse(
    (r) =>
      r
        .url()
        .includes(`/orders/${confirmed.order.id}/payment-schedule/reconcile`) &&
      r.request().method() === "POST",
  );
  await admin
    .getByRole("button", { name: "Capture authorizations", exact: true })
    .click();
  assert.ok((await captureResponse).ok());
  const schedule = await api(
    `${companyBase}/orders/${confirmed.order.id}/payment-schedule/reconcile`,
    {},
  );
  assert.equal(schedule.totals.paid, schedule.totals.total / 2);
  await shop.locator("#propositions-refresh").click();
  await shopReady();
  const text = await shop
    .getByRole("region", { name: "Échéancier de la commande" })
    .innerText();
  assert.match(text, /encaissés/);
  assert.match(text, /Payée/);
  assert.doesNotMatch(
    await shop.locator("[data-proposition-confirmed]").innerText(),
    /Virement attendu/,
    "A captured card installment must not become a bank-transfer instruction",
  );
  await shop.setViewportSize({ width: 390, height: 844 });
  assert.equal(
    await shop.evaluate(
      () => document.documentElement.scrollWidth > innerWidth,
    ),
    false,
  );
  await shop.screenshot({
    path: "artifacts/browser/commerce-configuration-alice-partial-mobile.png",
    fullPage: true,
  });
  assert.deepEqual(errors, []);
  console.log(
    "PASS merchant tariff create/publish/native4kg18EUR calculator; 2x template creation/company grant; isolated Alice weighted proposal/2x authorization/native Admin capture/paid+remaining/mobile; no JS errors.",
  );
} finally {
  const revoked = await fetch(`${base}${companyBase}/buyers/${customer.id}`, {
    method: "DELETE",
    headers: { authorization: `Bearer ${token}` },
  });
  assert.equal(revoked.status, 204);
  await admin
    .screenshot({
      path: "artifacts/browser/commerce-configuration-last-state.png",
      fullPage: true,
    })
    .catch(() => {});
  await browser.close();
}
