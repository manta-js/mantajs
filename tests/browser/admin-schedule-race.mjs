import assert from "node:assert/strict";
import { chromium } from "@playwright/test";
import { mkdir } from "node:fs/promises";

const base = "http://127.0.0.1:9101";
const config = await (await fetch(base + "/demo/config")).json();
const login = await fetch(base + "/auth/user/emailpass", {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({
    email: "demo-admin@example.test",
    password: "DemoAdmin!2026",
  }),
});
assert.equal(login.status, 200);
const { token } = await login.json();
async function api(path) {
  const response = await fetch(base + path, {
    headers: { authorization: `Bearer ${token}` },
  });
  const data = await response.json();
  assert.equal(
    response.status,
    200,
    `${path}: ${JSON.stringify(data).slice(0, 300)}`,
  );
  return data;
}
const companyA = `/admin/b2b/companies/${config.company_ids.A}`;
const { propositions } = await api(companyA + "/propositions");
let selected;
for (const p of propositions.filter(
  (p) =>
    p.status === "confirmed" &&
    p.payment_code === "card_2x" &&
    p.payment_schedule?.totals.paid > 0 &&
    p.payment_schedule?.totals.authorized === 0,
)) {
  const { order } = await api(
    `/admin/orders/${p.order_id}?fields=*payment_collections.payments`,
  );
  const payments = (order.payment_collections || []).flatMap(
    (c) => c.payments || [],
  );
  if (
    payments.length &&
    payments.every((p) => p.captured_at || p.canceled_at)
  ) {
    selected = p;
    break;
  }
}
assert.ok(
  selected,
  "Run the schedules scenario first: a captured Company A 2x order is required",
);
const alternate = propositions.find((p) => p.id !== selected.id);
const discussionAlternate = propositions.find(
  (p) =>
    p.id !== selected.id &&
    [
      "draft",
      "requested",
      "published",
      "changes_requested",
      "customer_rejected",
      "merchant_rejected",
    ].includes(p.status),
);
assert.ok(
  alternate,
  "A second synthetic proposal is required for the selection race",
);
const display = (p) => String(p.draft_order.display_id || p.id.slice(-8));
const browser = await chromium.launch();
const context = await browser.newContext({
  viewport: { width: 1440, height: 1100 },
});
context.setDefaultTimeout(20000);
const page = await context.newPage();
const errors = [];
page.on("pageerror", (error) => errors.push(error.message));
const ready = () =>
  page.waitForFunction(() => {
    const selector = document.querySelector("#proposal-company");
    return selector && !selector.disabled;
  });
const choose = async (p) => {
  await page
    .getByRole("button")
    .filter({
      has: page.getByText(`Quote ${display(p)}`, { exact: true }),
    })
    .click();
  await ready();
  await page
    .getByRole("heading", { name: `Quote ${display(p)}`, exact: true })
    .waitFor();
};
let release;
async function delayedReconcile(navigate, check) {
  await choose(selected);
  const reconcilePath = `${companyA}/orders/${selected.order_id}/payment-schedule/reconcile`;
  let started;
  const intercepted = new Promise((resolve) => {
    started = resolve;
  });
  const held = new Promise((resolve) => {
    release = resolve;
  });
  const matcher = (url) => url.pathname === reconcilePath;
  await page.route(matcher, async (route) => {
    // The chosen native payments are already captured: only a harmless reconciliation runs.
    const response = await route.fetch();
    assert.equal(response.status(), 200);
    started();
    await held;
    await route.fulfill({ response });
  });
  await page
    .getByRole("button", { name: "Capture authorizations", exact: true })
    .click();
  await intercepted;
  await navigate();
  const stale = [];
  const onRequest = (request) => {
    if (new URL(request.url()).pathname.startsWith(companyA + "/propositions"))
      stale.push(request.url());
  };
  page.on("request", onRequest);
  const completed = page.waitForResponse(
    (r) => new URL(r.url()).pathname === reconcilePath,
  );
  release();
  release = undefined;
  await completed;
  await page.waitForTimeout(500);
  await check();
  assert.deepEqual(
    stale,
    [],
    "An old schedule completion must not reload its previous company or proposal",
  );
  page.off("request", onRequest);
  await page.unroute(matcher);
}
try {
  await page.goto(base + "/app");
  await page
    .getByPlaceholder("Email", { exact: true })
    .fill("demo-admin@example.test");
  await page
    .getByPlaceholder("Password", { exact: true })
    .fill("DemoAdmin!2026");
  await page
    .getByRole("button", { name: "Continue with Email", exact: true })
    .click();
  await page.waitForURL((url) => !url.pathname.endsWith("/login"));
  await page.goto(base + "/app/propositions");
  await ready();
  await page.locator("#proposal-company").selectOption(config.company_ids.A);
  await ready();
  await delayedReconcile(
    async () => {
      await page
        .locator("#proposal-company")
        .selectOption(config.company_ids.B);
      await ready();
    },
    async () => {
      assert.equal(
        await page.locator("#proposal-company").inputValue(),
        config.company_ids.B,
      );
      await page
        .getByRole("heading", { name: "Prepare quote", exact: true })
        .waitFor();
      assert.equal(
        await page
          .getByRole("heading", {
            name: `Quote ${display(selected)}`,
            exact: true,
          })
          .count(),
        0,
      );
    },
  );
  await mkdir("artifacts/browser", { recursive: true });
  await page.screenshot({
    path: "artifacts/browser/admin-schedule-company-race.png",
    fullPage: true,
  });
  await page.locator("#proposal-company").selectOption(config.company_ids.A);
  await ready();
  await delayedReconcile(
    () => choose(alternate),
    async () => {
      await page
        .getByRole("heading", {
          name: `Quote ${display(alternate)}`,
          exact: true,
        })
        .waitFor();
      assert.equal(
        await page
          .getByRole("heading", {
            name: `Quote ${display(selected)}`,
            exact: true,
          })
          .count(),
        0,
      );
    },
  );
  assert.ok(
    discussionAlternate,
    "An editable quote is required to check preserved unsaved edits",
  );
  await choose(selected);
  let began;
  const refreshStarted = new Promise((resolve) => {
    began = resolve;
  });
  const held = new Promise((resolve) => {
    release = resolve;
  });
  const collectionMatcher = (url) =>
    url.pathname === companyA + "/propositions";
  await page.route(collectionMatcher, async (route) => {
    const response = await route.fetch();
    assert.equal(response.status(), 200);
    began();
    await held;
    await route.fulfill({ response });
  });
  await page
    .locator("#quote-merchant-message")
    .fill("Message de contrôle du rafraîchissement différé.");
  await page.getByRole("button", { name: "Send message", exact: true }).click();
  await refreshStarted;
  await choose(discussionAlternate);
  const quantity = page
    .locator("[data-proposal-line]")
    .first()
    .getByLabel("Quantity", { exact: true });
  await quantity.fill("7");
  const completed = page.waitForResponse(
    (r) => new URL(r.url()).pathname === companyA + "/propositions",
  );
  release();
  release = undefined;
  await completed;
  await page.waitForTimeout(500);
  assert.equal(
    await page
      .getByRole("heading", {
        name: `Quote ${display(discussionAlternate)}`,
        exact: true,
      })
      .count(),
    1,
    "A late discussion refresh must preserve the selected quote",
  );
  assert.equal(
    await quantity.inputValue(),
    "7",
    "A late refresh must preserve unsaved edits on the new quote",
  );
  await page.unroute(collectionMatcher);
  assert.deepEqual(errors, []);
  console.log(
    "PASS delayed native reconciliation cannot restore Company A after A→B navigation or reopen an old proposition after same-company selection; no new captures, no JS errors.",
  );
} finally {
  release?.();
  await browser.close();
}
