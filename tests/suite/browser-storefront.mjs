import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { suiteClient } from "./client.mjs";
import { selectNativeDelivery } from "./browser-ui.mjs";
const [fixturePath, ev] = process.argv.slice(2);
const confirmLabel = process.env.SUITE_CONFIRM_LABEL || "Confirmer la commande";
const storefrontUrl =
  process.env.SUITE_STOREFRONT_URL || "http://127.0.0.1:18809";
assert.ok(
  ["127.0.0.1", "localhost"].includes(new URL(storefrontUrl).hostname),
  "Synthetic loopback storefront required",
);
const s = await suiteClient(
  fixturePath,
  resolve(ev, "CUSTOMER_PRECONDITIONS.json"),
);
await s.admin("/admin/b2b/quote-settings", "POST", {
  merchant_initiated: true,
  customer_initiated: true,
});
const { chromium } = createRequire(process.env.SUITE_PLAYWRIGHT_PACKAGE)(
  "@playwright/test",
);
const receipt = {
  status: "running",
  started_at: new Date().toISOString(),
  scenarios: [],
  boundary:
    "Real source storefront and native Medusa backend; API enables quote settings only; customer login, cart, RFQ and message use UI.",
};
const save = () =>
  writeFileSync(
    resolve(ev, "CUSTOMER_BROWSER.json"),
    JSON.stringify(receipt, null, 2),
  );
const b = await chromium.launch({
  executablePath: process.env.SUITE_CHROMIUM,
  args: ["--no-sandbox"],
});
let p;
try {
  p = await b.newPage({ viewport: { width: 1440, height: 1000 } });
  p.setDefaultTimeout(20000);
  await p.goto(storefrontUrl);
  await p.waitForLoadState("networkidle");
  await p.locator("#login input[name=email]").fill(s.fixture.alice.email);
  await p.locator("#login input[name=password]").fill(s.fixture.alice.password);
  await p.getByRole("button", { name: "Se connecter", exact: true }).click();
  await p.getByRole("button", { name: "Déconnexion", exact: true }).waitFor();
  await p.locator("#context").selectOption(s.c);
  await p
    .getByRole("button", { name: "Ajouter au panier", exact: true })
    .first()
    .click();
  await p.locator("#checkout").waitFor();
  await p.getByLabel("Téléphone de réception").fill("+33100000000");
  await p
    .getByRole("button", { name: "Calculer la livraison", exact: true })
    .click();
  await p.locator("#shipping-option").waitFor();
  receipt.selected_delivery_name = (
    await p.locator("#shipping-option option:checked").textContent()
  ).split(" · ")[0];
  await p.screenshot({ path: resolve(ev, "customer-company-cart.png") });
  receipt.scenarios.push({
    name: "Customer login, Company selection, cart and delivery prepared through real storefront UI",
    status: "passed",
  });
  save();
  const transferred = p.waitForResponse(
    (r) =>
      r.request().method() === "POST" &&
      /\/cart-transfers$/.test(new URL(r.url()).pathname),
  );
  await p
    .getByRole("button", {
      name: "Demander un devis pour ce panier",
      exact: true,
    })
    .click();
  const response = await transferred;
  assert.ok([200, 201, 202].includes(response.status()));
  const result = await response.json();
  assert.equal(result.transfer.status, "completed");
  receipt.rfq_id = result.proposition.id;
  receipt.native_draft_id =
    result.proposition.draft_order_id ||
    result.proposition.order_id ||
    result.proposition.draft_order?.id;
  const message = "Synthetic customer UI RFQ " + Date.now();
  await p.locator("#quote-discussion textarea[name=text]").fill(message);
  await p
    .getByRole("button", { name: "Envoyer le message", exact: true })
    .click();
  await p.getByText(message, { exact: false }).waitFor();
  await p.reload();
  await p.getByText(message, { exact: false }).waitFor();
  await p.getByText(message, { exact: false }).scrollIntoViewIfNeeded();
  await p.screenshot({ path: resolve(ev, "customer-rfq-message.png") });
  receipt.customer_message = message;
  receipt.scenarios.push({
    name: "Customer requests RFQ and sends persistent message through real storefront UI",
    status: "passed",
  });
  await p.context().close();
  const mc = await b.newContext({ viewport: { width: 1440, height: 1000 } });
  const merchant = await mc.newPage();
  p = merchant;
  merchant.setDefaultTimeout(20000);
  await merchant.goto("http://127.0.0.1:9978/app/login");
  await merchant.locator("input[name=email]").fill(s.fixture.merchant.email);
  await merchant
    .locator("input[type=password]")
    .fill(s.fixture.merchant.password);
  await merchant.getByRole("button", { name: /Continue/ }).click();
  await merchant.waitForURL((u) => !u.pathname.endsWith("/login"));
  const rfqPath = "/app/b2b/quote-requests/" + receipt.rfq_id;
  await merchant.goto("http://127.0.0.1:9978" + rfqPath);
  await merchant.getByText(message, { exact: true }).waitFor();
  await merchant
    .getByRole("link", { name: "Prepare offer", exact: true })
    .click();
  await merchant.getByRole("button", { name: "Save", exact: true }).waitFor();
  // Each native line has its own form and edit/check icon.
  const nativeItem = merchant.getByRole("dialog").locator("form").first();
  await nativeItem.getByRole("button").last().click();
  const quantity = nativeItem.locator('input[name="quantity"]');
  const proposedQuantity = Number(await quantity.inputValue()) + 1;
  await quantity.fill(String(proposedQuantity));
  const updatedItem = merchant.waitForResponse(
    (r) =>
      r.request().method() === "POST" &&
      new URL(r.url()).pathname.includes("/items/"),
  );
  await nativeItem.getByRole("button").last().click();
  assert.equal((await updatedItem).status(), 200);
  await quantity.waitFor({ state: "hidden" });
  receipt.proposed_quantity = proposedQuantity;
  await merchant.screenshot({
    path: resolve(ev, "merchant-prepare-native.png"),
  });
  await merchant.getByRole("button", { name: "Save", exact: true }).click();
  await merchant.waitForURL((u) => !u.pathname.endsWith("/items"));
  if (
    await merchant
      .getByRole("link", { name: "Add shipping", exact: true })
      .count()
  ) {
    await selectNativeDelivery(merchant);
  } else {
    await merchant
      .getByRole("link", { name: "Edit shipping", exact: true })
      .waitFor();
    await merchant
      .getByText(receipt.selected_delivery_name, { exact: true })
      .first()
      .waitFor();
    receipt.delivery = "Customer UI selected delivery preserved in native RFQ";
  }
  await merchant
    .getByRole("link", { name: "Back to negotiation", exact: true })
    .click();
  const published = merchant.waitForResponse(
    (r) => r.request().method() === "POST" && r.url().endsWith("/publish"),
  );
  await merchant
    .getByRole("button", { name: "Make available", exact: true })
    .click();
  assert.equal((await published).status(), 200);
  const reply = "Synthetic merchant UI reply " + Date.now();
  await merchant.getByLabel("Write a message").fill(reply);
  await merchant
    .getByRole("button", { name: "Post message", exact: true })
    .click();
  await merchant.getByText(reply, { exact: true }).waitFor();
  await merchant
    .getByRole("heading", { name: /^Quote request #/ })
    .scrollIntoViewIfNeeded();
  await merchant.screenshot({
    path: resolve(ev, "merchant-rfq-published.png"),
  });
  if (process.env.SUITE_SALES_OFFER_ID) {
    await merchant.goto(
      "http://127.0.0.1:9978/app/b2b/sales-proposals/" +
        process.env.SUITE_SALES_OFFER_ID,
    );
    const header = merchant.getByRole("heading", { name: /^Sales proposal #/ });
    await header.waitFor();
    await merchant.waitForLoadState("networkidle");
    await header.scrollIntoViewIfNeeded();
    await merchant.screenshot({
      path: resolve(ev, "merchant-sales-published.png"),
    });
    receipt.sales_visual_offer_id = process.env.SUITE_SALES_OFFER_ID;
  }
  receipt.scenarios.push({
    name: "Merchant edits native RFQ, preserves or selects delivery, publishes and replies through UI",
    status: "passed",
  });
  save();
  await mc.close();
  p = await b.newPage({ viewport: { width: 1440, height: 1000 } });
  p.setDefaultTimeout(20000);
  await p.goto(storefrontUrl);
  await p.waitForLoadState("networkidle");
  await p.locator("#login input[name=email]").fill(s.fixture.alice.email);
  await p.locator("#login input[name=password]").fill(s.fixture.alice.password);
  await p.getByRole("button", { name: "Se connecter", exact: true }).click();
  await p.getByRole("button", { name: "Déconnexion", exact: true }).waitFor();
  await p.locator("#context").selectOption(s.c);
  await p.locator('[data-proposition="' + receipt.rfq_id + '"]').click();
  await p.getByText(reply, { exact: false }).waitFor();
  await p
    .getByRole("button", { name: confirmLabel, exact: true })
    .waitFor();
  await p
    .getByRole("button", { name: confirmLabel, exact: true })
    .scrollIntoViewIfNeeded();
  await p.screenshot({ path: resolve(ev, "customer-published-offer.png") });
  const accepting = p.waitForResponse(
    (r) => r.request().method() === "POST" && r.url().endsWith("/confirm"),
  );
  await p
    .getByRole("button", { name: confirmLabel, exact: true })
    .click();
  const accepted = await accepting;
  assert.equal(accepted.status(), 200);
  const order = (await accepted.json()).order;
  assert.equal(order.id, receipt.native_draft_id);
  const persistedOrder = (await s.admin("/admin/b2b/orders/" + order.id)).order;
  assert.equal(persistedOrder.items[0].quantity, receipt.proposed_quantity);
  await p.locator("[data-proposition-confirmed]").waitFor();
  await p.locator("[data-proposition-confirmed]").scrollIntoViewIfNeeded();
  await p.screenshot({ path: resolve(ev, "customer-accepted-same-order.png") });
  receipt.accepted_order_id = order.id;
  receipt.scenarios.push({
    name: "Customer sees merchant reply and accepts through storefront UI into same native Order",
    status: "passed",
  });
  receipt.status = "passed";
} catch (error) {
  receipt.status = "failed";
  receipt.failure = error.message;
  if (p && !p.isClosed()) {
    await p.screenshot({ path: resolve(ev, "CUSTOMER_FAILED.png") });
    writeFileSync(
      resolve(ev, "CUSTOMER_FAILED_ARIA.txt"),
      await p.locator("body").ariaSnapshot(),
    );
  }
  throw error;
} finally {
  receipt.finished_at = new Date().toISOString();
  save();
  await b.close();
}
