import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium } from "@playwright/test";

const backend = process.env.BACKEND_URL || "http://127.0.0.1:9101";
const storefront = process.env.STOREFRONT_URL || "http://127.0.0.1:8101";
assert.match(backend, /^http:\/\/(127\.0\.0\.1|localhost):\d+$/);
assert.match(storefront, /^http:\/\/(127\.0\.0\.1|localhost):\d+$/);
const fixture = await (await fetch(backend + "/demo/config")).json();
let token;
async function api(
  route,
  body,
  auth = token,
  method = body === undefined ? "GET" : "POST",
) {
  const response = await fetch(backend + route, {
    method,
    headers: {
      "content-type": "application/json",
      "x-publishable-api-key": fixture.publishable_key,
      ...(auth ? { authorization: `Bearer ${auth}` } : {}),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    cache: "no-store",
  });
  const data = response.status === 204 ? {} : await response.json();
  assert.ok(
    response.ok,
    `${route}: ${response.status} ${JSON.stringify(data).slice(0, 500)}`,
  );
  return data;
}
token = (
  await api(
    "/auth/user/emailpass",
    { email: "demo-admin@example.test", password: "DemoAdmin!2026" },
    null,
  )
).token;
const original = (await api("/admin/bank-transfer-settings"))
  .bank_transfer_settings;
const originalProviders = (
  await api(`/admin/regions/${fixture.region_id}?fields=id,*payment_providers`)
).region.payment_providers.map((p) => p.id);
await mkdir("artifacts/browser", { recursive: true });
const browser = await chromium.launch();
const merchant = await browser.newContext({
  viewport: { width: 1440, height: 1100 },
});
const buyer = await browser.newContext({
  viewport: { width: 1440, height: 1100 },
  acceptDownloads: true,
});
const admin = await merchant.newPage(),
  shop = await buyer.newPage();
const errors = [],
  forbiddenRequests = [];
for (const page of [admin, shop]) {
  page.setDefaultTimeout(25000);
  page.on("pageerror", (error) => errors.push(error.message));
}
shop.on("request", (request) => {
  if (/\/store\/b2b(?:\/|$)/i.test(new URL(request.url()).pathname))
    forbiddenRequests.push(request.url());
});
const currentOrder = async (id) =>
  await api(`/admin/bank-transfers/orders/${id}`);
const normalizeMoney = (text) => text.replace(/\s/g, "");
try {
  await api(`/admin/regions/${fixture.region_id}`, {
    payment_providers: [
      ...new Set([...originalProviders, "pp_bank-transfer_bank"]),
    ],
  });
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
  await admin.goto(backend + "/app/settings/bank-transfer");
  await admin.locator("#bank-transfer-enabled").check();
  await admin.locator("#bank-transfer-proof-required").check();
  await admin
    .locator("#bank-transfer-instructions")
    .fill(
      "Compte de démonstration BANK VIDEO. Référence : numéro de commande. Aucun virement réel.",
    );
  const saved = admin.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === "/admin/bank-transfer-settings" &&
      response.request().method() === "POST",
  );
  await admin
    .getByRole("button", { name: "Save settings", exact: true })
    .click();
  assert.ok((await saved).ok());
  await admin.screenshot({
    path: "artifacts/browser/bank-standalone-settings.png",
    fullPage: true,
  });

  await shop.goto(storefront + "/bank-transfer.html");
  await shop.locator("#bank-login input[name=email]").fill(fixture.alice.email);
  await shop
    .locator("#bank-login input[name=password]")
    .fill(fixture.alice.password);
  await shop
    .locator("#bank-login")
    .getByRole("button", { name: "Se connecter", exact: true })
    .click();
  await shop.locator("#bank-prepare-cart").waitFor();
  await shop
    .locator("#bank-prepare-cart")
    .getByRole("button", { name: "Préparer mon panier", exact: true })
    .click();
  await shop.locator("#bank-proof-file").waitFor();
  assert.equal(
    await shop.locator("#bank-confirm-order").isDisabled(),
    true,
    "The client must transmit a required proof before commitment",
  );
  assert.match(await shop.locator("body").textContent(), /BANK VIDEO/);
  const pdf = Buffer.from(
    "%PDF-1.4\n% Synthetic standalone bank proof only\n%%EOF\n",
  );
  await shop.locator("#bank-proof-file").setInputFiles({
    name: "preuve-virement-video.pdf",
    mimeType: "application/pdf",
    buffer: pdf,
  });
  const uploaded = shop.waitForResponse(
    (response) =>
      /\/store\/bank-transfers\/carts\/[^/]+\/proof$/.test(
        new URL(response.url()).pathname,
      ) && response.request().method() === "POST",
  );
  await shop.locator("#bank-proof-upload").click();
  assert.ok((await uploaded).ok());
  await shop.locator("[data-bank-proof-download]").waitFor();
  await shop.waitForFunction(
    () => !document.querySelector("#bank-confirm-order")?.disabled,
  );
  assert.equal(await shop.locator("#bank-confirm-order").isDisabled(), false);
  const downloadPromise = shop.waitForEvent("download");
  await shop.locator("[data-bank-proof-download]").first().click();
  const download = await downloadPromise;
  assert.equal(download.suggestedFilename(), "preuve-virement-video.pdf");
  const completed = shop.waitForResponse(
    (response) =>
      /\/store\/carts\/[^/]+\/complete$/.test(
        new URL(response.url()).pathname,
      ) && response.request().method() === "POST",
  );
  await shop.locator("#bank-confirm-order").click();
  const completionResponse = await completed;
  assert.ok(completionResponse.ok());
  const completion = await completionResponse.json();
  assert.equal(completion.type, "order");
  const orderId = completion.order.id;
  await shop.locator("[data-bank-order-status]").waitFor();
  let view = await currentOrder(orderId);
  assert.equal(Number(view.bank_transfer.totals.paid), 0);
  assert.ok(Number(view.bank_transfer.totals.remaining) > 0);
  await shop.screenshot({
    path: "artifacts/browser/bank-standalone-pending-desktop.png",
    fullPage: true,
  });
  await shop.setViewportSize({ width: 390, height: 844 });
  assert.ok(
    await shop.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
    "The standalone bank checkout fits a mobile screen",
  );
  await shop.screenshot({
    path: "artifacts/browser/bank-standalone-pending-mobile.png",
    fullPage: true,
  });

  await admin.goto(backend + "/app/bank-transfers");
  await admin.locator(`[data-bank-order="${orderId}"]`).click();
  await admin.locator("[data-bank-transfer-detail]").waitFor();
  const reviewed = admin.waitForResponse(
    (response) =>
      new URL(response.url()).pathname ===
        `/admin/bank-transfers/orders/${orderId}/review` &&
      response.request().method() === "POST",
  );
  await admin
    .getByRole("button", { name: "Accept proof", exact: true })
    .click();
  assert.ok((await reviewed).ok());
  view = await currentOrder(orderId);
  assert.equal(
    Number(view.bank_transfer.totals.paid),
    0,
    "Proof approval never fabricates receipt of bank money",
  );
  const total = Number(view.bank_transfer.totals.total);
  await admin.locator("#bank-receipt-amount").fill(String(total));
  await admin
    .locator("#bank-receipt-reference")
    .fill(`VIREMENT-VIDEO-FICTIF-${orderId}`);
  const received = admin.waitForResponse(
    (response) =>
      new URL(response.url()).pathname ===
        `/admin/bank-transfers/orders/${orderId}/receipts` &&
      response.request().method() === "POST",
  );
  await admin
    .getByRole("button", { name: "Record received funds", exact: true })
    .click();
  assert.ok((await received).ok());
  view = await currentOrder(orderId);
  assert.equal(Number(view.bank_transfer.totals.remaining), 0);
  assert.equal(Number(view.bank_transfer.totals.paid), total);
  await admin.screenshot({
    path: "artifacts/browser/bank-standalone-admin-received.png",
    fullPage: true,
  });
  const refreshed = shop.waitForResponse(
    (response) =>
      new URL(response.url()).pathname.endsWith(
        `/store/bank-transfers/orders/${orderId}`,
      ) && response.request().method() === "GET",
  );
  await shop.locator("#bank-refresh-order").click();
  assert.ok((await refreshed).ok());
  const formattedTotal = new Intl.NumberFormat("fr-FR", {
    style: "currency",
    currency: completion.order.currency_code,
  }).format(total);
  await shop.waitForFunction(
    (expected) =>
      (document.querySelector("[data-bank-paid]")?.textContent || "")
        .replace(/\s/g, "")
        .includes(expected),
    normalizeMoney(formattedTotal),
  );
  assert.match(
    normalizeMoney(await shop.locator("[data-bank-remaining]").textContent()),
    /0,00/,
  );
  await shop.screenshot({
    path: "artifacts/browser/bank-standalone-paid-mobile.png",
    fullPage: true,
  });
  assert.deepEqual(
    forbiddenRequests,
    [],
    "The standalone bank page does not call B2B Store APIs",
  );
  assert.deepEqual(errors, []);
  console.log(
    "PASS standalone bank video journey: native personal cart/order, private proof, independent merchant review/receipt, desktop/mobile and zero B2B Store requests.",
  );
} finally {
  await api(`/admin/regions/${fixture.region_id}`, {
    payment_providers: originalProviders,
  });
  await browser.close();
  await api("/admin/bank-transfer-settings", original);
}
