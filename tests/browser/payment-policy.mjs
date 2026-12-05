import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium } from "@playwright/test";
const base = "http://127.0.0.1:9101";
const config = await (await fetch(`${base}/demo/config`)).json();
let token;
async function api(path, body, auth = token) {
  const r = await fetch(base + path, {
    method: body === undefined ? "GET" : "POST",
    headers: {
      "content-type": "application/json",
      "x-publishable-api-key": config.publishable_key,
      ...(auth ? { authorization: `Bearer ${auth}` } : {}),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const data = await r.json();
  assert.ok(r.ok, `${path}: ${r.status} ${JSON.stringify(data).slice(0, 600)}`);
  return data;
}
token = (
  await api("/auth/user/emailpass", {
    email: "demo-admin@example.test",
    password: "DemoAdmin!2026",
  })
).token;
const stamp = Date.now().toString(36),
  code = `browser_policy_${stamp}`;
const original = await api("/admin/b2b/payment-catalog");
const provider = original.providers.find((p) => p.id.includes("demo-card"))?.id;
assert.ok(provider, "Install the demonstration card provider");
const company = (
  await api("/admin/b2b/companies", {
    name: `Payment browser ${stamp}`,
    slug: `payment-browser-${stamp}`,
    currency_code: "eur",
  })
).company;
const alice = (await api("/auth/customer/emailpass", config.alice)).token;
const { customer } = await api("/store/customers/me", undefined, alice);
const adminBase = `/admin/b2b/companies/${company.id}`;
await api(`${adminBase}/buyers`, { customer_id: customer.id });
const address = {
  label: "Payment browser Paris",
  first_name: "Alice",
  last_name: "Demo",
  company: company.name,
  address_1: "12 rue des Ateliers",
  city: "Paris",
  postal_code: "75002",
  country_code: "fr",
};
const shipping = (
  await api(`${adminBase}/addresses`, { ...address, kind: "shipping" })
).address;
await api(`${adminBase}/addresses`, { ...address, kind: "billing" });
const f = config.proposition_demo;
const p = (
  await api(`${adminBase}/propositions`, {
    customer_id: customer.id,
    region_id: f.region_id,
    sales_channel_id: f.sales_channel_id,
    shipping_address_id: shipping.id,
    items: [{ variant_id: f.variant_id, quantity: 1 }],
    shipping_option_id: f.weight_shipping_option_id,
  })
).proposition;
await mkdir("artifacts/browser", { recursive: true });
const browser = await chromium.launch();
const context = await browser.newContext({
  viewport: { width: 1440, height: 1100 },
});
const page = await context.newPage(),
  errors = [];
page.on("pageerror", (e) => errors.push(e.message));
page.setDefaultTimeout(20000);
async function clickPost(name, path) {
  const response = page.waitForResponse(
    (r) =>
      new URL(r.url()).pathname === path && r.request().method() === "POST",
  );
  await page.getByRole("button", { name, exact: true }).click();
  const r = await response;
  assert.ok(r.ok(), `${path}: ${r.status()} ${await r.text()}`);
}
try {
  await page.goto(`${base}/app`);
  await page
    .getByPlaceholder("Email", { exact: true })
    .fill("demo-admin@example.test");
  await page
    .getByPlaceholder("Password", { exact: true })
    .fill("DemoAdmin!2026");
  await page
    .getByRole("button", { name: "Continue with Email", exact: true })
    .click();
  await page.waitForURL((u) => !u.pathname.endsWith("/login"));
  await page.goto(`${base}/app/payment-terms`);
  await page
    .getByLabel("Loading catalog", { exact: true })
    .waitFor({ state: "detached" });
  await page.getByLabel("Option code", { exact: true }).fill(code);
  await page
    .getByLabel("Option name", { exact: true })
    .fill(`Browser policy ${stamp}`);
  await page
    .getByLabel("Payment provider", { exact: true })
    .selectOption(provider);
  await page
    .getByLabel("Available to companies by default", { exact: true })
    .check();
  await clickPost("Add or replace option", "/admin/b2b/payment-catalog");
  assert.ok(
    (
      await api(
        `/store/b2b/companies/${company.id}/payment-options`,
        undefined,
        alice,
      )
    ).payment_options.some((m) => m.code === code),
  );
  await page.getByLabel("Company", { exact: true }).selectOption(company.id);
  await page.getByText("Effective options:", { exact: false }).waitFor();
  const rule = page.getByLabel(`Browser policy ${stamp}`, { exact: true });
  await rule.selectOption("deny");
  await clickPost("Save permissions", `${adminBase}/payment-overrides`);
  assert.equal(
    (
      await api(
        `/store/b2b/companies/${company.id}/payment-options`,
        undefined,
        alice,
      )
    ).payment_options.some((m) => m.code === code),
    false,
  );
  await page
    .getByLabel("Scope", { exact: true })
    .selectOption(p.draft_order_id);
  await page
    .getByLabel("Loading permissions", { exact: true })
    .waitFor({ state: "detached" });
  await rule.selectOption("allow");
  await clickPost(
    "Save permissions",
    `${adminBase}/orders/${p.draft_order_id}/payment-overrides`,
  );
  const scoped = await api(
    `/store/b2b/companies/${company.id}/payment-options?resource_id=${p.draft_order_id}`,
    undefined,
    alice,
  );
  assert.ok(scoped.payment_options.some((m) => m.code === code));
  assert.equal(scoped.provenance.options[code], "resource");
  assert.equal(
    (
      await api(
        `/store/b2b/companies/${company.id}/payment-options`,
        undefined,
        alice,
      )
    ).payment_options.some((m) => m.code === code),
    false,
  );
  await page.screenshot({
    path: "artifacts/browser/payment-policy-desktop.png",
    fullPage: true,
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({
    path: "artifacts/browser/payment-policy-mobile.png",
    fullPage: true,
  });
  assert.equal(
    await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    ),
    false,
    "Payment settings must not overflow a mobile viewport",
  );
  assert.deepEqual(errors, []);
  console.log(
    JSON.stringify({
      browser: "payment-policy",
      company_id: company.id,
      draft_id: p.draft_order_id,
      desktop: true,
      mobile: true,
      shop_company_draft_rules: true,
    }),
  );
} finally {
  await browser.close();
  const revoked = await fetch(`${base}${adminBase}/buyers/${customer.id}`, {
    method: "DELETE",
    headers: { authorization: `Bearer ${token}` },
  });
  assert.equal(revoked.status, 204);
  await api("/admin/b2b/payment-catalog", {
    methods: original.catalog.methods,
  });
}
