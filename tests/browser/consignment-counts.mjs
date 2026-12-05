import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { chromium } from "@playwright/test";
import {
  api,
  database,
  episode,
  base,
  fixture,
  credentials,
} from "../consignment/environment.mjs";
import { countsFixture } from "../consignment/counts-fixtures.mjs";
const capture = process.argv.includes("--capture");
assert.ok(process.argv.slice(2).every((a) => a === "--capture"));
const stamp = Date.now(),
  out = path.join(
    episode,
    capture
      ? "captures/increment-06"
      : `preuves/increment-06/counts-browser-${stamp}`,
  );
await mkdir(out, { recursive: false }); // Never occupy or overwrite another capture.
const prefix = `increment-06-${capture ? "capture" : stamp}`,
  request = await api(),
  db = await database(),
  shots = [],
  errors = [],
  checks = [];
let owned, store, item, operationId;
async function history() {
  const r = {};
  for (const tab of [
    "consignment_request",
    "consignment_request_line",
    "consignment_sales_report",
    "consignment_sales_report_line",
    "consignment_return",
    "consignment_return_line",
    "consignment_logistics_operation",
    "order",
    "fulfillment",
    "fulfillment_item",
    "refund",
    "payment",
    "payment_capture",
  ])
    if ((await db.query("SELECT to_regclass($1) t", [tab])).rows[0].t)
      r[tab] = (await db.query(`SELECT * FROM "${tab}" ORDER BY id`)).rows;
  return r;
}
async function checkpoint() {
  const r = await history();
  for (const tab of [
    "consignment_stock_count",
    "consignment_stock_count_line",
    "consignment_stock_effect",
    "inventory_level",
    "reservation_item",
  ])
    r[tab] = (await db.query(`SELECT * FROM "${tab}" ORDER BY id`)).rows;
  return r;
}
const original = await history();
async function level(i, l) {
  const v = (
    await db.query(
      "SELECT stocked_quantity,reserved_quantity FROM inventory_level WHERE inventory_item_id=$1 AND location_id=$2 AND deleted_at IS NULL",
      [i, l],
    )
  ).rows[0];
  assert.ok(v);
  return {
    stocked: Number(v.stocked_quantity),
    reserved: Number(v.reserved_quantity),
  };
}
async function atlas() {
  const r = {};
  for (const [name, l] of Object.entries(fixture.locations))
    r[name] = await level(fixture.inventory_item_id, l.id);
  return r;
}
const initial = {
  "Warehouse North": { stocked: 87, reserved: 0 },
  "Warehouse South": { stocked: 20, reserved: 0 },
  "Atlas Centre": { stocked: 8, reserved: 0 },
  "Atlas Nord": { stocked: 0, reserved: 0 },
};
const beforeAtlas = await atlas();
assert.deepEqual(
  beforeAtlas,
  capture
    ? initial
    : Object.fromEntries(
        Object.entries(fixture.locations).map(([name, location]) => [
          name,
          { stocked: location.quantity, reserved: 0 },
        ]),
      ),
);
if (capture) {
  store = (await request("/admin/consignment/stores")).data.stores.find(
    (s) => s.name === "Atlas Centre" && s.company.name === "Atlas",
  );
  assert.ok(store);
  assert.equal(
    (
      await db.query(
        "SELECT count(*) FROM consignment_stock_count WHERE stock_location_id=$1 AND deleted_at IS NULL",
        [store.id],
      )
    ).rows[0].count,
    "0",
  );
  assert.equal(
    (
      await db.query(
        "SELECT count(*) FROM reservation_item WHERE deleted_at IS NULL",
      )
    ).rows[0].count,
    "0",
  );
  assert.equal(original.order.filter((x) => !x.deleted_at).length, 1);
  const reports = original.consignment_sales_report.filter(
    (x) => !x.deleted_at,
  );
  assert.equal(reports.length, 1);
  assert.equal(reports[0].status, "validated");
  const operations = (
    await request(`/admin/consignment/stores/${store.id}/operations`)
  ).data.operations;
  const deposit = operations.find(
    (x) => x.type === "request" && x.status === "approved",
  );
  const returned = operations.find((x) => x.type === "return");
  assert.ok(
    deposit?.shipment?.delivered_at && returned?.shipment?.delivered_at,
  );
  assert.equal(
    deposit.lines.reduce((n, l) => n + l.quantity, 0),
    15,
  );
  assert.equal(
    returned.lines.reduce((n, l) => n + l.quantity, 0),
    2,
  );
  const order = (
    await request(
      `/admin/orders/${original.order.find((x) => !x.deleted_at).id}?fields=id,total,currency_code,*items,*fulfillments,*payment_collections,*transactions`,
    )
  ).data.order;
  assert.equal(order.total, 400);
  assert.equal(order.items[0].quantity, 5);
  assert.equal(order.items[0].unit_price, 80);
  assert.equal(order.fulfillments.length, 0);
  assert.equal(order.payment_collections.length, 0);
  assert.equal(order.transactions.length, 0);
  item = fixture.inventory_item_id;
} else {
  owned = await countsFixture({ label: "counts-browser" });
  store = { ...owned.target, company: owned.company };
  item = owned.variants[0].inventory_item_id;
}
await writeFile(
  path.join(episode, ".private", prefix + "-before.json"),
  JSON.stringify(await checkpoint(), null, 2),
  { flag: "wx", mode: 0o600 },
);
const videoDir = path.join(episode, ".private", prefix + "-video");
const browser = await chromium.launch({ headless: true }),
  context = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
    locale: "en-US",
    ...(capture
      ? { recordVideo: { dir: videoDir, size: { width: 1440, height: 1000 } } }
      : {}),
  }),
  page = await context.newPage();
page.setDefaultTimeout(30000);
page.on("pageerror", (e) => errors.push(e.message));
page.on("console", (m) => {
  if (m.type() === "error") errors.push(m.text());
});
async function shot(name) {
  await page.waitForTimeout(capture ? 650 : 100);
  await page.screenshot({
    path: path.join(out, name + ".png"),
    fullPage: true,
    animations: "disabled",
  });
  shots.push(name + ".png");
}
async function current() {
  const r = await request(`/admin/consignment/counts/${operationId}`);
  assert.equal(r.status, 200);
  return r.data.count;
}
async function stock(n) {
  assert.deepEqual(await level(item, store.id), { stocked: n, reserved: 0 });
  checks.push({ current_native_stock: n, reservations: 0 });
}
try {
  const login = await context.request.post(base + "/auth/user/emailpass", {
    data: { email: credentials.email, password: credentials.password },
  });
  assert.equal(login.status(), 200);
  const { token } = await login.json();
  const session = await context.request.post(base + "/auth/session", {
    headers: { authorization: `Bearer ${token}` },
  });
  assert.equal(session.status(), 200);
  await page.goto(base + "/app/consignment/stores/" + store.id);
  await page.getByRole("button", { name: "Actions", exact: true }).click();
  await page
    .getByRole("menuitem", { name: "Count stock", exact: true })
    .waitFor();
  await shot("01-count-action-menu");
  await page
    .getByRole("menuitem", { name: "Count stock", exact: true })
    .click();
  await page
    .getByRole("heading", { name: "Count stock", exact: true })
    .waitFor();
  await page
    .getByLabel("Search variants", { exact: true })
    .fill(capture ? "Basket Runner" : owned.prefix);
  const lines = capture
    ? [{ title: "Basket Runner 42", counted: 7 }]
    : owned.variants.map((v, i) => ({
        title: v.title,
        counted: i === 0 ? 7 : 8,
      }));
  for (const l of lines) {
    await page
      .getByRole("button", {
        name: new RegExp(" / " + l.title + " · Expected: 8"),
      })
      .click();
    assert.ok(
      (await page
        .getByLabel("Expected (read only)", { exact: true })
        .getAttribute("readonly")) !== null,
    );
    assert.equal(
      await page
        .getByLabel("Expected (read only)", { exact: true })
        .inputValue(),
      "8",
    );
    await page.getByLabel("Counted", { exact: true }).fill(String(l.counted));
    if (!capture) {
      await page.getByLabel("Counted", { exact: true }).fill("-1");
      assert.equal(
        await page
          .getByLabel("Counted", { exact: true })
          .evaluate((e) => e.validity.valid),
        false,
      );
      await page.getByLabel("Counted", { exact: true }).fill(String(l.counted));
    }
    await shot("02-count-form-readonly-" + lines.indexOf(l));
    await page.getByRole("button", { name: "Add line", exact: true }).click();
  }
  if (!capture) {
    await page
      .getByRole("button", { name: "Remove", exact: true })
      .last()
      .click();
    await page
      .getByRole("button", {
        name: new RegExp(" / " + lines[1].title + " · Expected: 8"),
      })
      .click();
    await page.getByLabel("Counted", { exact: true }).fill("8");
    await page.getByRole("button", { name: "Add line", exact: true }).click();
  }
  await shot("03-all-count-lines");
  await page.getByRole("button", { name: "Save count", exact: true }).click();
  await page.waitForURL(/\/consignment\/operations\/ccount_/);
  operationId = page.url().split("/").pop();
  if (owned) owned.counts.push(operationId);
  await writeFile(
    path.join(episode, ".private", prefix + "-owned.json"),
    JSON.stringify(
      { count_id: operationId, store_id: store.id, item_id: item },
      null,
      2,
    ),
    { flag: "wx", mode: 0o600 },
  );
  const url = page.url(),
    draft = await current();
  assert.equal(draft.lines.length, lines.length);
  assert.deepEqual(
    draft.lines.map((l) => [l.expected, l.counted, l.variance]),
    lines.map((l) => [8, l.counted, l.counted - 8]),
  );
  assert.ok(draft.counted_at && draft.creator.id);
  await stock(8);
  await shot("04-draft-count");
  await page.getByRole("button", { name: "Validate", exact: true }).click();
  await page.getByRole("alertdialog").waitFor();
  await shot("05-contextual-validation-confirmation");
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Validate count", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Explain variance", exact: true })
    .waitFor();
  await page.getByText("To reconcile", { exact: true }).waitFor();
  assert.equal(page.url(), url);
  await stock(7);
  await shot("06-to-reconcile-variance-minus-one");
  await page
    .getByRole("button", { name: "Explain variance", exact: true })
    .click();
  await page
    .getByRole("heading", { name: "Explain variance", exact: true })
    .waitFor();
  assert.equal(
    await page.getByLabel("Variance reason", { exact: true }).inputValue(),
    "",
  );
  assert.equal(
    await page
      .getByRole("button", { name: "Save explanation", exact: true })
      .isDisabled(),
    true,
  );
  await shot("07-explicit-human-reason-required");
  await page
    .getByLabel("Variance reason", { exact: true })
    .fill("Confirmed loss");
  await shot("08-confirmed-loss-entered");
  await page
    .getByRole("button", { name: "Save explanation", exact: true })
    .click();
  await page.getByText("Resolved", { exact: true }).waitFor();
  assert.equal(page.url(), url);
  await stock(7);
  let resolved = await current();
  assert.equal(resolved.explanation.reason, "Confirmed loss");
  assert.ok(resolved.explanation.actor.id && resolved.explanation.date);
  assert.deepEqual(resolved.lines, draft.lines);
  await shot("09-resolved-history-eight-seven");
  await page.reload();
  await page.getByText("Resolved", { exact: true }).waitFor();
  assert.deepEqual(await current(), resolved);
  await shot("10-refreshed-audit-history");
  await page.getByRole("link", { name: "Back to store", exact: true }).click();
  const row = page
    .getByRole("row")
    .filter({ has: page.getByRole("link", { name: "Count", exact: true }) });
  await row.getByRole("cell", { name: "Resolved", exact: true }).waitFor();
  await shot("11-unified-operations");
  await row.getByRole("link", { name: "Count", exact: true }).click();
  await page
    .getByRole("heading", { name: "Stock count", exact: true })
    .waitFor();
  await page.getByRole("link", { name: "Back to store", exact: true }).click();
  await page.getByRole("tab", { name: "Stock", exact: true }).click();
  await page.getByRole("cell", { name: "7", exact: true }).waitFor();
  await page.reload();
  await page.getByRole("cell", { name: "7", exact: true }).waitFor();
  await shot("12-current-stock-seven");
  await page.setViewportSize({ width: 390, height: 844 });
  await shot("13-mobile-store");
  await page.goto(url);
  await page.getByText("Resolved", { exact: true }).waitFor();
  await shot("14-mobile-count-history");
  assert.ok(
    !/ccount_|cctline_|ceff_|variant_|bcomp_|operation_key/.test(
      await page.locator("body").innerText(),
    ),
  );
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto(base + "/app/inventory/" + item);
  await page.getByText(store.name, { exact: true }).first().waitFor();
  await shot("15-native-final-inventory");
  assert.deepEqual(await history(), original);
  if (capture) {
    assert.deepEqual(await atlas(), {
      ...initial,
      "Atlas Centre": { stocked: 7, reserved: 0 },
    });
    assert.equal(15, 5 + 2 + 1 + 7);
  } else assert.deepEqual(await atlas(), beforeAtlas);
  assert.deepEqual(errors, []);
  await writeFile(
    path.join(episode, ".private", prefix + "-after.json"),
    JSON.stringify(await checkpoint(), null, 2),
    { flag: "wx", mode: 0o600 },
  );
  await writeFile(
    path.join(out, "result.json"),
    JSON.stringify(
      {
        at: new Date().toISOString(),
        mode: capture ? "HOST capture" : "disposable smoke",
        checks,
        screenshots: shots,
        expected: 8,
        counted: 7,
        variance: -1,
        reason: "Confirmed loss",
        resolved: true,
        no_second_adjustment: true,
        original_native_histories_unchanged: true,
        refresh: true,
        operations_navigation: true,
        desktop_mobile: true,
        console_errors: errors,
        atlas: capture
          ? { North: 87, South: 20, Centre: 7, Nord: 0, reservations: 0 }
          : undefined,
        bookkeeping: capture ? "15 = 5 + 2 + 1 + 7" : undefined,
      },
      null,
      2,
    ),
    { flag: "wx" },
  );
  console.log(
    "PASS Count browser " +
      (capture ? "HOST capture" : "disposable smoke") +
      ": readonly Expected, Counted, all lines, native confirmation, explicit reason Drawer, same page, stock7/history8/7, refresh/Operations/desktop/mobile/no console errors",
  );
} catch (e) {
  await page.screenshot({
    path: path.join(out, "failure.png"),
    fullPage: true,
  });
  await writeFile(
    path.join(episode, ".private", prefix + "-failure.txt"),
    await page.locator("body").innerText(),
    { mode: 0o600 },
  );
  throw e;
} finally {
  const video = page.video();
  await context.close();
  await browser.close();
  if (capture && video) {
    const p = spawnSync(
      "ffmpeg",
      [
        "-n",
        "-i",
        await video.path(),
        "-c:v",
        "libx264",
        "-pix_fmt",
        "yuv420p",
        "-movflags",
        "+faststart",
        path.join(out, "admin-demo.mp4"),
      ],
      { stdio: "ignore" },
    );
    assert.equal(p.status, 0);
  }
  if (owned) await owned.cleanup();
  await db.end();
}
