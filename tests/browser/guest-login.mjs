import assert from "node:assert/strict";
import { chromium } from "@playwright/test";
const config = await (await fetch("http://127.0.0.1:9101/demo/config")).json();
const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 1100 } });
const ready = () =>
  page.waitForFunction(() => {
    const s = document.querySelector("#context");
    return s && !s.disabled;
  });
try {
  await page.goto("http://127.0.0.1:8101");
  await ready();
  const created = page.waitForResponse(
    (r) =>
      new URL(r.url()).pathname === "/api/store/carts" &&
      r.request().method() === "POST",
  );
  await page.getByRole("button", { name: "Ajouter au panier" }).first().click();
  await ready();
  const { cart } = await (await created).json();
  const auth = page.waitForResponse(
    (r) =>
      r.url().endsWith("/auth/customer/emailpass") &&
      r.request().method() === "POST",
  );
  await page.getByRole("button", { name: "Se connecter", exact: true }).click();
  await ready();
  const { token } = await (await auth).json();
  const headers = {
    authorization: `Bearer ${token}`,
    "x-publishable-api-key": config.publishable_key,
  };
  const me = await (
    await fetch("http://127.0.0.1:9101/store/customers/me", { headers })
  ).json();
  const after = await (
    await fetch(`http://127.0.0.1:9101/store/carts/${cart.id}`, { headers })
  ).json();
  assert.equal(
    after.cart.customer_id,
    me.customer.id,
    "Signing in must attach the existing guest cart to Alice",
  );
  assert.equal(
    await page.locator("[data-quantity]").inputValue(),
    "1",
    "Guest selection must survive sign-in",
  );
  await page
    .getByRole("button", { name: "Confirmer la commande de test" })
    .click();
  await ready();
  await page.getByRole("status").filter({ hasText: "enregistrée" }).waitFor();
  const orders = await (
    await fetch(
      "http://127.0.0.1:9101/store/orders?fields=%2Bcustomer_id&order=-created_at",
      {
        headers,
      },
    )
  ).json();
  // Verify the exact native cart/order link through its completion response.
  const completed = await fetch(
    `http://127.0.0.1:9101/store/carts/${cart.id}/complete`,
    {
      method: "POST",
      headers: { ...headers, "content-type": "application/json" },
      body: "{}",
    },
  );
  assert.equal(completed.status, 200);
  const { order } = await completed.json();
  assert.equal(
    orders.orders[0]?.id,
    order.id,
    "The latest order must be visible even after the native first-page limit is exceeded",
  );
  assert.equal(
    orders.orders.find((o) => o.id === order.id)?.customer_id,
    me.customer.id,
  );
  assert.ok(
    orders.orders.some((o) => o.id === order.id),
    "The exact order from the pre-login cart is in Alice history",
  );
  await page.evaluate((id) => {
    sessionStorage.setItem("carts", JSON.stringify({ personal: id }));
  }, cart.id);
  await page.reload();
  await ready();
  assert.equal(
    await page.locator("[data-quantity]").count(),
    0,
    "A completed cart restored after an uncertain response must be discarded",
  );
  const fresh = page.waitForResponse(
    (r) =>
      new URL(r.url()).pathname === "/api/store/carts" &&
      r.request().method() === "POST",
  );
  await page.getByRole("button", { name: "Ajouter au panier" }).first().click();
  await ready();
  assert.notEqual((await (await fresh).json()).cart.id, cart.id);
  console.log(
    "PASS guest-add -> Alice login -> same cart transferred -> native checkout -> exact order in Alice history.",
  );
} finally {
  await browser.close();
}
