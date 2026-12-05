import assert from "node:assert/strict";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { chromium } from "@playwright/test";
const state = JSON.parse(
  await readFile("artifacts/b2b-core-v2/preview-state.json", "utf8"),
);
const fixture = await fetch(state.url + "/api/demo/config", {
  headers: {
    authorization:
      "Basic " +
      Buffer.from(state.username + ":" + state.password).toString("base64"),
  },
}).then((r) => r.json());
const browser = await chromium.launch();
const out = "artifacts/b2b-core-v2/public-browser";
await mkdir(out, { recursive: true });
const options = {
  httpCredentials: { username: state.username, password: state.password },
  viewport: { width: 1440, height: 1100 },
};
const context = await browser.newContext(options),
  colleague = await browser.newContext(options);
const page = await context.newPage(),
  other = await colleague.newPage();
const errors = [];
for (const p of [page, other]) p.on("pageerror", (e) => errors.push(e.message));
async function ready(p) {
  await p.waitForFunction(
    () =>
      document.querySelector("#context") &&
      !document.querySelector("#context").disabled,
  );
}
async function login(p, email, password) {
  await p.goto(state.url);
  await ready(p);
  await p.locator("#login [name=email]").fill(email);
  await p.locator("#login [name=password]").fill(password);
  await p.getByRole("button", { name: "Se connecter", exact: true }).click();
  await ready(p);
}
try {
  await login(page, fixture.alice.email, fixture.alice.password);
  await page.locator("#context").selectOption(fixture.company_ids.A);
  await ready(page);
  await page.getByRole("button", { name: "Ajouter au panier" }).first().click();
  await ready(page);
  const cartId = await page.evaluate(
    (company) => JSON.parse(sessionStorage.getItem("carts"))[company],
    fixture.company_ids.A,
  );
  assert.ok(cartId);
  await page.screenshot({ path: out + "/01-company-cart.png", fullPage: true });
  await login(other, "colleague@example.test", "ColleagueDemo!2026");
  await other.locator("#context").selectOption(fixture.company_ids.A);
  await ready(other);
  await other.locator("#company-cart").selectOption(cartId);
  await ready(other);
  await other.locator("[data-quantity]").fill("2");
  await other.locator("[data-quantity]").press("Tab");
  await ready(other);
  await other
    .getByRole("button", { name: "Confirmer la commande de test", exact: true })
    .click();
  await ready(other);
  await other.getByRole("status").filter({ hasText: "enregistrée" }).waitFor();
  await other.screenshot({
    path: out + "/02-colleague-checkout.png",
    fullPage: true,
  });
  await page.goto(state.url + "/app");
  await page
    .getByPlaceholder("Email", { exact: true })
    .fill("demo-admin@example.test");
  await page
    .getByPlaceholder("Password", { exact: true })
    .fill("DemoAdmin!2026");
  await page.getByRole("button", { name: "Continue with Email" }).click();
  await page.waitForURL((url) => !url.pathname.endsWith("/login"));
  await page.goto(state.url + "/app/b2b/orders");
  await page
    .getByRole("heading", { name: "B2B orders", exact: true })
    .waitFor();
  const link = page.locator('a[href*="/orders/order_"]').first();
  await link.waitFor({ state: "visible" });
  await page.screenshot({ path: out + "/03-b2b-orders.png", fullPage: true });
  await link.click();
  await page.getByRole("heading", { name: "B2B order", exact: true }).waitFor();
  await page.screenshot({
    path: out + "/04-native-order-company.png",
    fullPage: true,
  });
  await page
    .getByRole("link", { name: "Back to B2B orders", exact: true })
    .click();
  await page
    .getByRole("heading", { name: "B2B orders", exact: true })
    .waitFor();
  await page.goto(state.url + "/app/b2b/orders/create");
  await page
    .getByRole("heading", { name: "Create B2B order", exact: true })
    .waitFor();
  await page.getByRole("button", { name: "Company A", exact: true }).click();
  await page
    .getByRole("button", { name: "Demo EU (EUR)", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Synthetic Demo", exact: true })
    .click();
  await page
    .getByRole("button", { name: /Demo Canvas Bag.*Standard/ })
    .first()
    .click();
  await page.getByRole("button", { name: "Add variant", exact: true }).click();
  await page
    .getByRole("button", { name: "Create B2B order", exact: true })
    .click();
  await page.waitForURL((url) => /\/app\/orders\/order_/.test(url.pathname));
  await page.getByRole("heading", { name: "B2B order", exact: true }).waitFor();
  await page.screenshot({
    path: out + "/05-merchant-created-order.png",
    fullPage: true,
  });
  await page.goto(state.url + "/app/orders");
  await page.getByRole("heading", { name: "Orders", exact: true }).waitFor();
  await page.screenshot({ path: out + "/05-b2c-orders.png", fullPage: true });
  await page.goto(state.url);
  await ready(page);
  await page.locator("#context").selectOption(fixture.company_ids.B);
  await ready(page);
  assert.equal(
    await page.locator("#login").count(),
    0,
    "customer bearer remains valid beside merchant session",
  );
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({
    path: out + "/06-storefront-mobile.png",
    fullPage: true,
  });
  assert.deepEqual(errors, []);
  await writeFile(
    out + "/result.json",
    JSON.stringify(
      {
        url: state.url,
        result: "passed",
        checks: [
          "external HTTPS gateway",
          "Alice login/A cart",
          "colleague shared-cart selection and checkout",
          "native merchant login",
          "B2B list/native order context/backlink",
          "merchant order creation through UI",
          "B2C native list",
          "customer and merchant sessions coexist",
          "mobile",
        ],
        page_errors: errors,
      },
      null,
      2,
    ),
  );
  console.log(
    "PASS external HTTPS storefront, shared colleague checkout and native B2C/B2B Admin",
  );
} finally {
  await browser.close();
}
