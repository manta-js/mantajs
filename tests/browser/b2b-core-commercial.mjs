import { chromium } from "@playwright/test";
import assert from "node:assert/strict";
import { signInAdmin } from "./admin-session.mjs";
import { mkdir, writeFile } from "node:fs/promises";
const base = process.env.BACKEND_URL || "http://127.0.0.1:9101";
assert.match(base, /^http:\/\/(localhost|127\.0\.0\.1):\d+$/);
const out = "artifacts/b2b-core-commercial-admin";
await mkdir(out, { recursive: true });
const fixture = await fetch(base + "/demo/config").then((response) =>
  response.json(),
);
const credentials = {
  email: process.env.DEMO_ADMIN_EMAIL || "demo-admin@example.test",
  password: process.env.DEMO_ADMIN_PASSWORD || "DemoAdmin!2026",
};
const { token } = await fetch(base + "/auth/user/emailpass", {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify(credentials),
}).then((response) => response.json());
assert.ok(token, "Synthetic Admin login must succeed");
async function request(path, method = "GET", body) {
  const response = await fetch(base + path, {
    method,
    headers: {
      authorization: `Bearer ${token}`,
      "content-type": "application/json",
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const data = response.status === 204 ? null : await response.json();
  assert.ok(
    response.ok,
    `${method} ${path}: ${response.status} ${JSON.stringify(data)}`,
  );
  return data;
}
const stamp = Date.now().toString(36);
const groupName = `Retail partners ${stamp}`;
const { price_list } = await request("/admin/price-lists", "POST", {
  title: `B2B audience proof ${stamp}`,
  description: "Synthetic draft list for Admin audience verification",
  type: "override",
  status: "draft",
  prices: [],
});
const { promotion } = await request("/admin/promotions", "POST", {
  code: `B2BUI${stamp.toUpperCase()}`,
  type: "standard",
  is_automatic: false,
  status: "draft",
  application_method: {
    type: "percentage",
    target_type: "order",
    allocation: "across",
    value: 5,
  },
});
const browser = await chromium.launch();
const context = await browser.newContext({
  viewport: { width: 1440, height: 1100 },
  locale: "en-US",
});
const page = await context.newPage();
const errors = [];
const consoleErrors = [];
const failedResponses = [];
page.on("pageerror", (error) => errors.push(error.message));
page.on("console", (message) => {
  if (message.type() === "error") consoleErrors.push(message.text());
});
page.on("response", (response) => {
  const pathname = new URL(response.url()).pathname;
  if (pathname.startsWith("/admin/b2b/") && response.status() >= 400)
    failedResponses.push({ path: pathname, status: response.status() });
});
let groupId;
async function screenshot(name) {
  await page.screenshot({ path: `${out}/${name}.png`, fullPage: true });
}
try {
  await page.goto(base + "/app");
  await signInAdmin(page, credentials);
  await page.goto(base + "/app/b2b/company-groups");
  await page
    .getByRole("heading", { name: "Company groups", exact: true })
    .waitFor();
  await page
    .getByRole("button", { name: "Create company group", exact: true })
    .click();
  await page.getByLabel("Name", { exact: true }).fill(groupName);
  await page
    .getByLabel("Description", { exact: true })
    .fill("Wholesale commercial audience");
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Create company group", exact: true })
    .click();
  await page.waitForURL((url) =>
    /\/b2b\/company-groups\/[^/]+$/.test(url.pathname),
  );
  groupId = new URL(page.url()).pathname.split("/").at(-1);
  await page.getByRole("heading", { name: groupName, exact: true }).waitFor();
  await page
    .getByRole("button", { name: "Add companies", exact: true })
    .click();
  await page
    .getByRole("dialog")
    .getByRole("searchbox", { name: "Search companies", exact: true })
    .fill("company-a");
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Company A", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Add selected companies", exact: true })
    .click();
  await page.getByRole("dialog").waitFor({ state: "hidden" });
  await page.getByRole("link", { name: "Company A", exact: true }).waitFor();
  assert.equal(
    (await request(`/admin/b2b/company-groups/${groupId}/companies`)).count,
    1,
  );
  await screenshot("01-company-group-members");
  for (const [kind, id] of [
    ["price-lists", price_list.id],
    ["promotions", promotion.id],
  ]) {
    await page.goto(`${base}/app/${kind}/${id}`);
    const widget = page
      .locator("div")
      .filter({
        has: page.getByRole("heading", {
          name: "Company audience",
          exact: true,
        }),
      })
      .filter({ has: page.getByRole("button", { name: "Edit", exact: true }) })
      .last();
    await widget.getByRole("button", { name: "Edit", exact: true }).click();
    await page
      .getByRole("dialog")
      .getByRole("searchbox", { name: "Search company groups", exact: true })
      .fill(groupName);
    await page
      .getByRole("dialog")
      .getByRole("button", { name: groupName, exact: true })
      .click();
    await page
      .getByRole("button", { name: "Save audience", exact: true })
      .click();
    await page.getByRole("dialog").waitFor({ state: "hidden" });
    assert.deepEqual(
      (await request(`/admin/b2b/${kind}/${id}/audience`)).company_group_ids,
      [groupId],
    );
    await screenshot(`02-${kind}-audience`);
  }
  await page.goto(base + "/app/b2b/orders");
  await page
    .getByRole("heading", { name: "B2B orders", exact: true })
    .waitFor();
  await page
    .getByRole("columnheader", { name: "Company", exact: true })
    .waitFor();
  await screenshot("03-b2b-orders");
  const companyOrder = (
    await request(
      `/admin/b2b/orders?company_id=${fixture.company_ids.A}&limit=1`,
    )
  ).orders[0];
  assert.ok(
    companyOrder,
    "A company order is required to verify the native detail widget",
  );
  {
    await page.goto(`${base}/app/orders/${companyOrder.id}`);
    await page
      .getByRole("heading", { name: "B2B order", exact: true })
      .waitFor();
    await page
      .getByRole("link", { name: "Back to B2B orders", exact: true })
      .waitFor();
    await screenshot("04-native-order-company-context");
  }
  await page.goto(base + "/app/b2b/orders/create");
  await page
    .getByRole("dialog")
    .getByRole("heading", { name: "Create B2B order", exact: true })
    .waitFor();
  // Satisfy native required fields before checking the missing-company guard.
  await page
    .getByLabel("Order email", { exact: true })
    .fill("validation@example.test");
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Create B2B order", exact: true })
    .click();
  await page
    .getByRole("alert")
    .filter({ hasText: "Select a company" })
    .waitFor();
  await screenshot("05-company-order-form");
  await page.goto(base + "/app/b2b/company-groups");
  await page.setViewportSize({ width: 390, height: 844 });
  await page
    .getByRole("heading", { name: "Company groups", exact: true })
    .waitFor();
  await screenshot("06-mobile-company-groups");
  assert.deepEqual(errors, []);
  await writeFile(
    `${out}/result.json`,
    JSON.stringify(
      {
        passed: true,
        group_id: groupId,
        price_list_id: price_list.id,
        promotion_id: promotion.id,
        errors,
      },
      null,
      2,
    ),
  );
  console.log(
    "PASS native B2B Admin: company-group creation/membership, price/promotion audiences, Orders table/context, order form validation, desktop/mobile.",
  );
} catch (error) {
  const body = await page.locator("body").innerText();
  await page.screenshot({ path: `${out}/failure.png`, fullPage: true });
  await writeFile(
    `${out}/failure.json`,
    JSON.stringify(
      {
        message: error.message,
        path: new URL(page.url()).pathname,
        body,
        errors,
        consoleErrors,
        failedResponses,
      },
      null,
      2,
    ),
  );
  throw error;
} finally {
  await browser.close();
  await request(`/admin/price-lists/${price_list.id}`, "DELETE").catch(
    () => {},
  );
  await request(`/admin/promotions/${promotion.id}`, "DELETE").catch(() => {});
  if (groupId)
    await request(`/admin/b2b/company-groups/${groupId}`, "DELETE").catch(
      () => {},
    );
}
