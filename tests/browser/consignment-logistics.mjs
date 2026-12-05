import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { chromium, expect } from "@playwright/test";
import {
  api,
  database,
  episode,
  base,
  fixture,
  credentials,
} from "../consignment/environment.mjs";
import { logisticsFixture } from "../consignment/logistics-fixtures.mjs";
const capture = process.argv.includes("--capture");
assert.ok(process.argv.slice(2).every((a) => a === "--capture"));
const stamp = Date.now(),
  out = path.join(
    episode,
    capture
      ? "captures/increment-03"
      : `preuves/increment-03/logistics-browser-${stamp}`,
  );
await mkdir(out, { recursive: false }); // Immutable output: even an existing empty directory is refused.
const request = await api(),
  db = await database(),
  shots = [],
  checks = [],
  errors = [];
let owned;
let store, requestId, source, item, variantTitle, productSearch;
const ordersBefore = (await db.query('SELECT * FROM "order" ORDER BY id')).rows;
const rejectedBefore = (
  await db.query(
    "SELECT * FROM consignment_request WHERE status='rejected' ORDER BY id",
  )
).rows;
async function checkpoint() {
  const data = {};
  for (const table of [
    "consignment_request",
    "consignment_request_line",
    "consignment_logistics_operation",
    "consignment_stock_effect",
    "fulfillment",
    "fulfillment_item",
    "inventory_level",
    "reservation_item",
    "consignment_company_stock_location",
    "order",
  ])
    data[table] = (await db.query(`SELECT * FROM "${table}" ORDER BY id`)).rows;
  return data;
}
const checkpointPrefix = `increment-03-${capture ? "capture" : stamp}`;
await writeFile(
  path.join(episode, ".private", checkpointPrefix + "-before.json"),
  JSON.stringify(await checkpoint(), null, 2),
  { flag: "wx", mode: 0o600 },
);
async function level(itemId, location) {
  const l = (
    await db.query(
      "SELECT * FROM inventory_level WHERE inventory_item_id=$1 AND location_id=$2 AND deleted_at IS NULL",
      [itemId, location],
    )
  ).rows[0];
  assert.ok(l);
  return {
    stocked: Number(l.stocked_quantity),
    reserved: Number(l.reserved_quantity),
  };
}
const beforeFixture = {};
for (const [name, l] of Object.entries(fixture.locations))
  beforeFixture[name] = await level(fixture.inventory_item_id, l.id);
if (capture) {
  assert.deepEqual(beforeFixture, {
    "Warehouse North": { stocked: 100, reserved: 0 },
    "Warehouse South": { stocked: 20, reserved: 0 },
    "Atlas Centre": { stocked: 0, reserved: 0 },
    "Atlas Nord": { stocked: 0, reserved: 0 },
  });
  assert.equal(
    (
      await db.query(
        "SELECT count(*) FROM reservation_item WHERE deleted_at IS NULL",
      )
    ).rows[0].count,
    "0",
  );
  const stores = (await request("/admin/consignment/stores")).data.stores;
  store = stores.find(
    (s) => s.name === "Atlas Centre" && s.company.name === "Atlas",
  );
  assert.ok(store);
  const operations = (
    await request(`/admin/consignment/stores/${store.id}/operations`)
  ).data.requests;
  const approved = operations.filter(
    (r) =>
      r.status === "approved" &&
      !r.shipment &&
      r.lines.length === 1 &&
      r.lines[0].variant_id === fixture.variant_id &&
      r.lines[0].quantity === 15,
  );
  assert.equal(approved.length, 1);
  requestId = approved[0].id;
  assert.equal(
    (await request("/admin/consignment/requests/" + requestId)).data.request
      .logistics_started,
    false,
  );
  source = fixture.locations["Warehouse North"];
  source.name = "Warehouse North";
  item = fixture.inventory_item_id;
  await writeFile(
    path.join(episode, ".private/increment-03-capture-owned.json"),
    JSON.stringify(
      {
        episode,
        request_id: requestId,
        source_id: source.id,
        target_id: store.id,
        rejected_before: rejectedBefore,
      },
      null,
      2,
    ),
    { flag: "wx", mode: 0o600 },
  );
} else {
  owned = await logisticsFixture("logistics-browser");
  store = { ...owned.target, company: owned.company };
  source = owned.source;
  item = owned.variants[0].inventory_item_id;
  variantTitle = owned.variants[0].title;
  productSearch = owned.prefix;
}
const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({
  viewport: { width: 1440, height: 1000 },
  locale: "en-US",
  ...(capture
    ? {
        recordVideo: {
          dir: path.join(out, "video"),
          size: { width: 1440, height: 1000 },
        },
      }
    : {}),
});
const page = await context.newPage();
page.setDefaultTimeout(30000);
page.on("pageerror", (e) => errors.push(e.message));
async function shot(name) {
  await page.waitForTimeout(capture ? 900 : 200);
  await page.screenshot({
    path: path.join(out, name + ".png"),
    fullPage: true,
    animations: "disabled",
  });
  shots.push(name + ".png");
}
async function current() {
  const r = await request("/admin/consignment/requests/" + requestId);
  assert.equal(r.status, 200);
  return r.data.request;
}
async function stock(expectedSource, expectedTarget, label) {
  assert.deepEqual(await level(item, source.id), expectedSource);
  assert.deepEqual(await level(item, store.id), expectedTarget);
  checks.push({ label, source: expectedSource, target: expectedTarget });
}
try {
  await page.goto(base + "/app");
  await page.getByPlaceholder("Email", { exact: true }).fill(credentials.email);
  await page
    .getByPlaceholder("Password", { exact: true })
    .fill(credentials.password);
  await page.getByRole("button", { name: "Continue with Email" }).click();
  await page.getByText("Consignment", { exact: true }).first().waitFor();
  await page.getByText("Runner Supply", { exact: true }).first().waitFor();
  assert.ok(
    !(await page.locator("body").innerText()).includes(
      "Consignment Plugin Demo",
    ),
  );
  if (!capture) {
    await page.goto(base + "/app/consignment/stores/" + store.id);
    await page
      .getByRole("button", { name: "Create request", exact: true })
      .click();
    await page
      .getByRole("heading", { name: "Create request", exact: true })
      .waitFor();
    await page
      .getByLabel("Search variants", { exact: true })
      .fill(productSearch);
    await page.getByRole("button", { name: new RegExp(variantTitle) }).click();
    await page.getByLabel("Quantity", { exact: true }).fill("15");
    await page.getByRole("button", { name: "Add line", exact: true }).click();
    await page
      .getByRole("button", { name: "Save request", exact: true })
      .click();
    await page.waitForURL(/\/consignment\/operations\//);
    requestId = page.url().split("/").pop();
    owned.owned.push(requestId);
    await page.getByRole("button", { name: "Submit", exact: true }).click();
    await page.getByRole("button", { name: "Approve", exact: true }).click();
    await page
      .getByRole("alertdialog")
      .getByRole("button", { name: "Confirm approval", exact: true })
      .click();
  } else await page.goto(base + "/app/consignment/operations/" + requestId);
  await page.getByText("Approved", { exact: true }).waitFor();
  const approved = await current();
  const approval = JSON.stringify(approved.approval);
  const operationURL = page.url();
  await stock(
    { stocked: 100, reserved: 0 },
    { stocked: 0, reserved: 0 },
    "approved",
  );
  await shot("01-approved-before-preparation");
  await page.getByRole("button", { name: "Prepare", exact: true }).click();
  await page
    .getByRole("heading", { name: "Prepare shipment", exact: true })
    .waitFor();
  await page.getByRole("combobox").click();
  await page.getByRole("option", { name: source.name, exact: true }).waitFor();
  await shot("02-source-warehouse-picker");
  await page.getByRole("option", { name: source.name, exact: true }).click();
  await shot("02b-preparation-confirmation");
  const preparing = page.getByRole("dialog");
  await preparing
    .getByRole("button", { name: "Prepare shipment", exact: true })
    .click();
  await page.getByRole("button", { name: "Ship", exact: true }).waitFor();
  await page.getByText("Prepared", { exact: true }).waitFor();
  assert.equal(page.url(), operationURL);
  await stock(
    { stocked: 100, reserved: 15 },
    { stocked: 0, reserved: 0 },
    "prepared",
  );
  let r = await current();
  assert.ok(r.shipment.packed_at);
  assert.equal(r.shipment.shipped_at, null);
  const packed = r.shipment.packed_at;
  await shot("03-native-packed-shipment");
  assert.equal(
    await page
      .getByRole("button", { name: "Cancel request", exact: true })
      .count(),
    0,
  );
  await page.goto(base + "/app/inventory/" + item);
  await page.getByText(source.name, { exact: true }).first().waitFor();
  await shot("04-native-inventory-reserved");
  await page.goto(operationURL);
  await page.getByRole("button", { name: "Ship", exact: true }).click();
  await page.getByRole("alertdialog").waitFor();
  await shot("05-shipment-confirmation");
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Confirm shipment", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Confirm receipt", exact: true })
    .waitFor();
  await page.getByText("Shipped", { exact: true }).waitFor();
  assert.equal(page.url(), operationURL);
  await stock(
    { stocked: 85, reserved: 0 },
    { stocked: 0, reserved: 0 },
    "shipped",
  );
  r = await current();
  assert.ok(r.shipment.shipped_at);
  assert.equal(r.shipment.packed_at, packed);
  const shipped = r.shipment.shipped_at;
  await shot("06-native-shipped-shipment");
  await page.getByRole("link", { name: "Back to store", exact: true }).click();
  await page.getByRole("tab", { name: "Stock", exact: true }).click();
  await page.getByRole("cell", { name: "0", exact: true }).first().waitFor();
  await shot("07-store-still-zero");
  await page.goto(operationURL);
  await page
    .getByRole("button", { name: "Confirm receipt", exact: true })
    .click();
  await page.getByRole("alertdialog").waitFor();
  await shot("08-complete-receipt-confirmation");
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Confirm receipt", exact: true })
    .click();
  await page.getByText("Complete receipt confirmed", { exact: true }).waitFor();
  assert.equal(page.url(), operationURL);
  await stock(
    { stocked: 85, reserved: 0 },
    { stocked: 15, reserved: 0 },
    "received",
  );
  r = await current();
  assert.ok(r.shipment.delivered_at);
  assert.equal(r.shipment.shipped_at, shipped);
  assert.equal(r.shipment.packed_at, packed);
  assert.equal(JSON.stringify(r.approval), approval);
  const nativeDates = r.shipment;
  await shot("09-native-delivered-shipment");
  await page.reload();
  await page.getByText("Complete receipt confirmed", { exact: true }).waitFor();
  assert.deepEqual((await current()).shipment, nativeDates);
  await shot("10-delivered-refreshed");
  await page.getByRole("link", { name: "Back to store", exact: true }).click();
  await page
    .getByRole("link", { name: "Request", exact: true })
    .first()
    .waitFor();
  await page.getByRole("cell", { name: "Received", exact: true }).waitFor();
  await shot("11-operations-refreshed");
  await page.getByRole("tab", { name: "Stock", exact: true }).click();
  await page.getByRole("cell", { name: "15", exact: true }).waitFor();
  await shot("12-store-stock-fifteen");
  await page.reload();
  await page.getByRole("cell", { name: "15", exact: true }).waitFor();
  await page.setViewportSize({ width: 390, height: 844 });
  await shot("13-mobile-stock");
  await page.goto(operationURL);
  await page.getByText("Complete receipt confirmed", { exact: true }).waitFor();
  await shot("14-mobile-shipment");
  assert.ok(
    !/creq_|clog_|ceff_|consignment_operation|variant_|bcomp_/.test(
      await page.locator("body").innerText(),
    ),
  );
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto(base + "/app/inventory/" + item);
  await page.getByText(source.name, { exact: true }).first().waitFor();
  await shot("15-native-final-inventory");
  const op = (
    await db.query(
      "SELECT * FROM consignment_logistics_operation WHERE request_id=$1",
      [requestId],
    )
  ).rows[0];
  assert.ok(op);
  const native = (
    await db.query(
      "SELECT * FROM fulfillment WHERE metadata->>'consignment_operation'=$1 AND deleted_at IS NULL",
      [op.operation_key],
    )
  ).rows;
  assert.equal(native.length, 1);
  assert.ok(
    native[0].packed_at && native[0].shipped_at && native[0].delivered_at,
  );
  const linkTable = (
    await db.query(
      "SELECT table_name AS tablename FROM information_schema.columns WHERE column_name='consignment_request_id' AND table_name LIKE '%fulfillment%' AND table_schema='public'",
    )
  ).rows[0].tablename;
  assert.equal(
    (
      await db.query(
        `SELECT count(*) FROM "${linkTable}" WHERE consignment_request_id=$1 AND fulfillment_id=$2 AND deleted_at IS NULL`,
        [requestId, native[0].id],
      )
    ).rows[0].count,
    "1",
  );
  if (capture) {
    const final = {};
    for (const [name, l] of Object.entries(fixture.locations))
      final[name] = await level(fixture.inventory_item_id, l.id);
    assert.deepEqual(final, {
      "Warehouse North": { stocked: 85, reserved: 0 },
      "Warehouse South": { stocked: 20, reserved: 0 },
      "Atlas Centre": { stocked: 15, reserved: 0 },
      "Atlas Nord": { stocked: 0, reserved: 0 },
    });
    assert.equal(
      (
        await db.query(
          "SELECT count(*) FROM reservation_item WHERE deleted_at IS NULL",
        )
      ).rows[0].count,
      "0",
    );
  } else
    for (const [name, l] of Object.entries(fixture.locations))
      assert.deepEqual(
        await level(fixture.inventory_item_id, l.id),
        beforeFixture[name],
      );
  assert.deepEqual(
    (await db.query('SELECT * FROM "order" ORDER BY id')).rows,
    ordersBefore,
  );
  assert.deepEqual(
    (
      await db.query(
        "SELECT * FROM consignment_request WHERE status='rejected' ORDER BY id",
      )
    ).rows,
    rejectedBefore,
  );
  assert.deepEqual(errors, []);
  await writeFile(
    path.join(episode, ".private", checkpointPrefix + "-after.json"),
    JSON.stringify(await checkpoint(), null, 2),
    { flag: "wx", mode: 0o600 },
  );
  await writeFile(
    path.join(out, "result.json"),
    JSON.stringify(
      {
        at: new Date().toISOString(),
        mode: capture ? "capture" : "smoke",
        checks,
        screenshots: shots,
        native_dates: nativeDates,
        native_orders_unchanged: true,
        actual_module_link: true,
        same_operation_page: true,
        complete_receipt_only: true,
        refresh: true,
        mobile: true,
        rejected_request_unchanged: true,
        browser_errors: errors,
      },
      null,
      2,
    ),
    { flag: "wx" },
  );
  console.log(
    "PASS logistics browser " +
      (capture ? "HOST capture" : "disposable smoke") +
      ": source picker, prepare/ship/complete receipt, native dates/inventory, refresh, mobile, actual link",
  );
} catch (error) {
  await page.screenshot({
    path: path.join(out, "failure.png"),
    fullPage: true,
  });
  await writeFile(
    path.join(out, "failure.txt"),
    await page.locator("body").innerText(),
  );
  throw error;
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
