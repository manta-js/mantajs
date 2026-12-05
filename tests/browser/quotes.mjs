import assert from "node:assert/strict";
import { chromium } from "@playwright/test";
import { mkdir } from "node:fs/promises";
const backend = "http://127.0.0.1:9101",
  store = "http://127.0.0.1:8101";
const fixture = await (await fetch(backend + "/demo/config")).json();
const auth = await (
  await fetch(backend + "/auth/user/emailpass", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      email: "demo-admin@example.test",
      password: "DemoAdmin!2026",
    }),
  })
).json();
const headers = {
  authorization: `Bearer ${auth.token}`,
  "content-type": "application/json",
};
const settings = (
  await (await fetch(backend + "/admin/b2b/quote-settings", { headers })).json()
).quote_settings;
const browser = await chromium.launch();
const merchant = await browser.newContext({
    viewport: { width: 1440, height: 1100 },
  }),
  customer = await browser.newContext({
    viewport: { width: 390, height: 844 },
  });
const admin = await merchant.newPage(),
  shop = await customer.newPage(),
  errors = [];
for (const page of [admin, shop]) {
  page.setDefaultTimeout(20000);
  page.on("pageerror", (e) => errors.push(e.message));
}
const ready = () =>
  shop.waitForFunction(() => {
    const el = document.querySelector("#context");
    return el && !el.disabled;
  });
try {
  await admin.goto(backend + "/app");
  await admin
    .getByPlaceholder("Email", { exact: true })
    .fill("demo-admin@example.test");
  await admin
    .getByPlaceholder("Password", { exact: true })
    .fill("DemoAdmin!2026");
  await admin.getByRole("button", { name: "Continue with Email" }).click();
  await admin.waitForURL((url) => !url.pathname.endsWith("/login"));
  await admin.goto(backend + "/app/quotes");
  await admin.getByRole("heading", { name: "Quotes", exact: true }).waitFor();
  await admin.locator("#quotes-customer-enabled").check();
  await admin
    .getByRole("button", { name: "Save settings", exact: true })
    .click();
  await admin
    .getByRole("status")
    .filter({ hasText: "Settings saved" })
    .waitFor();
  await shop.goto(store);
  await ready();
  await shop.getByRole("button", { name: "Se connecter", exact: true }).click();
  await ready();
  await shop.locator("#context").selectOption(fixture.company_ids.A);
  await ready();
  await shop
    .locator(`[data-add="${fixture.proposition_demo.variant_id}"]`)
    .click();
  await ready();
  const created = shop.waitForResponse(
    (r) =>
      new URL(r.url()).pathname.endsWith(
        `/companies/${fixture.company_ids.A}/quotes`,
      ) && r.request().method() === "POST",
  );
  await shop.locator("#quote-request-cart").click();
  const response = await created;
  assert.ok(response.ok(), await response.text());
  const quote = (await response.json()).quote;
  await ready();
  await shop.locator(`[data-proposition="${quote.id}"]`).click();
  await shop
    .locator("[data-proposition-status]")
    .filter({ hasText: "Devis demandé" })
    .waitFor();
  await shop
    .locator("#quote-discussion textarea")
    .fill("Merci de prévoir une livraison la semaine prochaine.");
  await shop.locator("#quote-discussion button").click();
  await ready();
  await shop
    .getByText("Merci de prévoir une livraison la semaine prochaine.", {
      exact: false,
    })
    .waitFor();
  await admin.locator("#proposal-company").selectOption(fixture.company_ids.A);
  await admin.waitForFunction(
    () => !document.querySelector("#proposal-company")?.disabled,
  );
  await admin
    .getByRole("button", { name: "Refresh quotes", exact: true })
    .click();
  await admin.waitForFunction(
    () => !document.querySelector("#proposal-company")?.disabled,
  );
  const card = admin.locator(`[data-proposition="${quote.id}"]`);
  if (await card.count()) await card.click();
  else
    await admin
      .getByText(`Quote ${quote.draft_order.display_id}`, {
        exact: false,
      })
      .first()
      .click();
  await admin
    .locator("#quote-merchant-message")
    .fill("Bien reçu, je prépare le devis.");
  await admin
    .getByRole("button", { name: "Send message", exact: true })
    .click();
  await admin
    .getByText("Bien reçu, je prépare le devis.", { exact: true })
    .waitFor();
  await shop.locator("#propositions-refresh").click();
  await ready();
  await shop
    .getByText("Bien reçu, je prépare le devis.", { exact: false })
    .waitFor();
  await mkdir("artifacts/browser", { recursive: true });
  await shop.screenshot({
    path: "artifacts/browser/quote-customer-rfq-mobile.png",
    fullPage: true,
  });
  await admin.screenshot({
    path: "artifacts/browser/quote-admin-discussion.png",
    fullPage: true,
  });
  assert.equal(
    await shop.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    ),
    false,
    "Mobile RFQ must not overflow",
  );
  assert.deepEqual(errors, []);
  console.log(
    "Quote browser: native Admin initiation setting, Alice mobile RFQ and bilateral messages passed",
  );
} finally {
  await fetch(backend + "/admin/b2b/quote-settings", {
    method: "POST",
    headers,
    body: JSON.stringify(settings),
  });
  await browser.close();
}
