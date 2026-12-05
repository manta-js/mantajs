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
import { returnsFixture } from "../consignment/returns-fixtures.mjs";
const capture = process.argv.includes("--capture");
assert.ok(process.argv.slice(2).every((a) => a === "--capture"));
const stamp = Date.now(),
  out = path.join(
    episode,
    capture
      ? "captures/increment-05"
      : `preuves/increment-05/returns-browser-${stamp}`,
  );
await mkdir(out, { recursive: false });
const request = await api(),
  db = await database(),
  shots = [],
  checks = [],
  errors = [];
let owned, store, destination, item, operationId, lookupProduct;
const smokeSearch = `return-picker-${stamp}`;
const prefix = `increment-05-${capture ? "capture" : stamp}`;
async function history() {
  const result = {};
  for (const table of [
    "consignment_request",
    "consignment_request_line",
    "consignment_sales_report",
    "consignment_sales_report_line",
    "order",
  ])
    result[table] = (
      await db.query(`SELECT * FROM "${table}" ORDER BY id`)
    ).rows;
  return result;
}
const original = await history();
async function checkpoint() {
  const result = await history();
  for (const table of [
    "consignment_return",
    "consignment_return_line",
    "consignment_logistics_operation",
    "consignment_stock_effect",
    "inventory_level",
    "reservation_item",
    "fulfillment",
    "fulfillment_item",
  ])
    result[table] = (
      await db.query(`SELECT * FROM "${table}" ORDER BY id`)
    ).rows;
  return result;
}
await writeFile(
  path.join(episode, ".private", prefix + "-before.json"),
  JSON.stringify(await checkpoint(), null, 2),
  { flag: "wx", mode: 0o600 },
);
async function level(itemId, location) {
  const l = (
    await db.query(
      "SELECT stocked_quantity,reserved_quantity FROM inventory_level WHERE inventory_item_id=$1 AND location_id=$2 AND deleted_at IS NULL",
      [itemId, location],
    )
  ).rows[0];
  assert.ok(l);
  return {
    stocked: Number(l.stocked_quantity),
    reserved: Number(l.reserved_quantity),
  };
}
async function atlas() {
  const result = {};
  for (const [name, l] of Object.entries(fixture.locations))
    result[name] = await level(fixture.inventory_item_id, l.id);
  return result;
}
const beforeAtlas = await atlas();
if (capture) {
  assert.deepEqual(beforeAtlas, {
    "Warehouse North": { stocked: 85, reserved: 0 },
    "Warehouse South": { stocked: 20, reserved: 0 },
    "Atlas Centre": { stocked: 10, reserved: 0 },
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
  assert.equal(original.order.filter((o) => !o.deleted_at).length, 1);
  assert.equal(
    original.consignment_sales_report.filter(
      (o) => !o.deleted_at && o.status === "validated",
    ).length,
    1,
  );
  store = (await request("/admin/consignment/stores")).data.stores.find(
    (s) => s.name === "Atlas Centre" && s.company.name === "Atlas",
  );
  assert.ok(store);
  assert.equal(
    (
      await db.query(
        "SELECT count(*) FROM consignment_return WHERE stock_location_id=$1 AND deleted_at IS NULL",
        [store.id],
      )
    ).rows[0].count,
    "0",
  );
  destination = {
    ...fixture.locations["Warehouse North"],
    name: "Warehouse North",
  };
  item = fixture.inventory_item_id;
} else {
  const p = await request("/admin/products", {
    method: "POST",
    body: {
      title: smokeSearch,
      handle: smokeSearch,
      options: [
        {
          title: "Size",
          values: Array.from({ length: 31 }, (_, i) => "Unmanaged " + i),
        },
      ],
      variants: Array.from({ length: 31 }, (_, i) => ({
        title: "Unmanaged " + i,
        sku: smokeSearch + "-" + i,
        manage_inventory: false,
        options: { Size: "Unmanaged " + i },
        prices: [],
      })),
    },
  });
  assert.equal(p.status, 200);
  lookupProduct = p.data.product.id;
  owned = await returnsFixture("returns-browser");
  assert.equal(
    (
      await request("/admin/products/" + owned.product.id, {
        method: "POST",
        body: { title: smokeSearch + " store product" },
      })
    ).status,
    200,
  );
  store = { ...owned.target, company: owned.company };
  destination = owned.source;
  item = owned.variants[0].inventory_item_id;
}
const browser = await chromium.launch({ headless: true }),
  context = await browser.newContext({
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
  }),
  page = await context.newPage();
page.setDefaultTimeout(30000);
page.on("pageerror", (e) => errors.push(e.message));
async function shot(name) {
  await page.waitForTimeout(capture ? 700 : 150);
  await page.screenshot({
    path: path.join(out, name + ".png"),
    fullPage: true,
    animations: "disabled",
  });
  shots.push(name + ".png");
}
async function current() {
  const r = await request("/admin/consignment/returns/" + operationId);
  assert.equal(r.status, 200);
  return r.data.return;
}
async function stock(storeQ, reserved, destQ, label) {
  const source = await level(item, store.id),
    target = await level(item, destination.id);
  assert.deepEqual(source, { stocked: storeQ, reserved });
  assert.deepEqual(target, { stocked: destQ, reserved: 0 });
  checks.push({ label, source_store: source, destination_warehouse: target });
}
const initialWarehouse = capture ? 85 : 100;
try {
  await page.goto(base + "/app");
  await page.getByPlaceholder("Email", { exact: true }).fill(credentials.email);
  await page
    .getByPlaceholder("Password", { exact: true })
    .fill(credentials.password);
  await page.getByRole("button", { name: "Continue with Email" }).click();
  await page.getByText("Consignment", { exact: true }).first().waitFor();
  await page.getByText("Runner Supply", { exact: true }).first().waitFor();
  await page.goto(base + "/app/consignment/stores/" + store.id);
  await page.getByRole("button", { name: "Actions", exact: true }).click();
  await page
    .getByRole("menuitem", { name: "Return items", exact: true })
    .waitFor();
  await shot("01-store-action-menu");
  await page
    .getByRole("menuitem", { name: "Return items", exact: true })
    .click();
  await page
    .getByRole("heading", { name: "Return items", exact: true })
    .waitFor();
  await page
    .getByLabel("Search variants", { exact: true })
    .fill(capture ? "Basket Runner" : smokeSearch);
  const variants = capture
    ? [{ title: "Basket Runner 42", qty: 2 }]
    : owned.variants.map((v, i) => ({ title: v.title, qty: i === 0 ? 2 : 3 }));
  for (const v of variants) {
    await page
      .getByRole("button", { name: new RegExp(" / " + v.title + "(?: ·|$)") })
      .click();
    await page.getByLabel("Quantity", { exact: true }).fill(String(v.qty));
    await page.getByRole("button", { name: "Add line", exact: true }).click();
  }
  await shot("02-return-creation-all-lines");
  await page.getByRole("button", { name: "Save return", exact: true }).click();
  await page.waitForURL(/\/consignment\/operations\/cret_/);
  operationId = page.url().split("/").pop();
  if (owned) owned.returnOwned.push(operationId);
  const operationURL = page.url();
  let r = await current();
  assert.equal(r.store.id, store.id);
  assert.equal(r.lines.length, variants.length);
  const frozen = {
    company: r.company,
    store: r.store,
    lines: r.lines,
    creator: r.creator,
  };
  await writeFile(
    path.join(episode, ".private", prefix + "-owned.json"),
    JSON.stringify(
      {
        operation_id: operationId,
        source_id: store.id,
        target_id: destination.id,
        item_id: item,
      },
      null,
      2,
    ),
    { flag: "wx", mode: 0o600 },
  );
  await stock(10, 0, initialWarehouse, "draft");
  await shot("03-draft-return");
  await page.getByRole("button", { name: "Prepare", exact: true }).click();
  await page
    .getByRole("heading", { name: "Prepare return", exact: true })
    .waitFor();
  await page.getByRole("combobox").click();
  await page
    .getByRole("option", { name: destination.name, exact: true })
    .waitFor();
  await shot("04-destination-warehouse-picker");
  await page
    .getByRole("option", { name: destination.name, exact: true })
    .click();
  await shot("05-contextual-preparation");
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Prepare shipment", exact: true })
    .click();
  await page.getByRole("button", { name: "Ship", exact: true }).waitFor();
  assert.equal(page.url(), operationURL);
  await stock(10, 2, initialWarehouse, "prepared");
  r = await current();
  const packed = r.shipment.packed_at;
  assert.ok(packed);
  assert.equal(r.shipment.shipped_at, null);
  await shot("06-packed-shipment");
  await page.goto(base + "/app/inventory/" + item);
  await page.getByText(store.name, { exact: true }).first().waitFor();
  await shot("07-native-store-reservations");
  await page.goto(operationURL);
  await page.getByRole("button", { name: "Ship", exact: true }).click();
  await page.getByRole("alertdialog").waitFor();
  await shot("08-shipment-confirmation");
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Confirm shipment", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Confirm receipt", exact: true })
    .waitFor();
  assert.equal(page.url(), operationURL);
  await stock(8, 0, initialWarehouse, "shipped");
  r = await current();
  assert.equal(r.shipment.packed_at, packed);
  const shipped = r.shipment.shipped_at;
  assert.ok(shipped);
  await shot("09-shipped-return");
  await page.getByRole("link", { name: "Back to store", exact: true }).click();
  await page.getByRole("tab", { name: "Stock", exact: true }).click();
  await page.getByRole("cell", { name: "8", exact: true }).waitFor();
  await shot("10-store-stock-eight-before-receipt");
  await page.goto(operationURL);
  await page
    .getByRole("button", { name: "Confirm receipt", exact: true })
    .click();
  await page.getByRole("alertdialog").waitFor();
  await shot("11-complete-receipt-confirmation");
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Confirm receipt", exact: true })
    .click();
  await page.getByText("Complete receipt confirmed", { exact: true }).waitFor();
  assert.equal(page.url(), operationURL);
  await stock(8, 0, initialWarehouse + 2, "received");
  r = await current();
  assert.equal(r.shipment.packed_at, packed);
  assert.equal(r.shipment.shipped_at, shipped);
  assert.ok(r.shipment.delivered_at);
  assert.deepEqual(
    { company: r.company, store: r.store, lines: r.lines, creator: r.creator },
    frozen,
  );
  const dates = {
    packed_at: packed,
    shipped_at: shipped,
    delivered_at: r.shipment.delivered_at,
  };
  await shot("12-native-delivered-return");
  await page.reload();
  await page.getByText("Complete receipt confirmed", { exact: true }).waitFor();
  assert.deepEqual((await current()).shipment, r.shipment);
  await shot("13-return-refreshed");
  await page.getByRole("link", { name: "Back to store", exact: true }).click();
  await page
    .getByRole("link", { name: "Return", exact: true })
    .first()
    .waitFor();
  const row = page
    .getByRole("row")
    .filter({ has: page.getByRole("link", { name: "Return", exact: true }) });
  await row.getByRole("cell", { name: "Received", exact: true }).waitFor();
  await shot("14-unified-operations");
  await row.getByRole("link", { name: "Return", exact: true }).click();
  await page
    .getByRole("heading", { name: "Unsold return", exact: true })
    .waitFor();
  await page.getByRole("link", { name: "Back to store", exact: true }).click();
  await page.getByRole("tab", { name: "Stock", exact: true }).click();
  await page.getByRole("cell", { name: "8", exact: true }).waitFor();
  await page.reload();
  await page.getByRole("cell", { name: "8", exact: true }).waitFor();
  await shot("15-stock-refreshed");
  await page.setViewportSize({ width: 390, height: 844 });
  await shot("16-mobile-store");
  await page.goto(operationURL);
  await page.getByText("Complete receipt confirmed", { exact: true }).waitFor();
  await shot("17-mobile-return");
  assert.ok(
    !/cret_|clog_|ceff_|consignment_operation|variant_|bcomp_/.test(
      await page.locator("body").innerText(),
    ),
  );
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto(base + "/app/inventory/" + item);
  await page.getByText(destination.name, { exact: true }).first().waitFor();
  await shot("18-native-final-inventory");
  const op = (
    await db.query(
      "SELECT * FROM consignment_logistics_operation WHERE return_id=$1",
      [operationId],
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
  const link = (
    await db.query(
      "SELECT table_name FROM information_schema.columns WHERE column_name='consignment_return_id' AND table_schema='public' AND table_name LIKE '%fulfillment%'",
    )
  ).rows[0].table_name;
  assert.equal(
    (
      await db.query(
        `SELECT count(*) FROM "${link}" WHERE consignment_return_id=$1 AND fulfillment_id=$2 AND deleted_at IS NULL`,
        [operationId, native[0].id],
      )
    ).rows[0].count,
    "1",
  );
  if (capture) {
    assert.deepEqual(await atlas(), {
      "Warehouse North": { stocked: 87, reserved: 0 },
      "Warehouse South": { stocked: 20, reserved: 0 },
      "Atlas Centre": { stocked: 8, reserved: 0 },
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
  } else assert.deepEqual(await atlas(), beforeAtlas);
  assert.deepEqual(await history(), original);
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
        mode: capture ? "capture" : "smoke",
        checks,
        screenshots: shots,
        native_dates: dates,
        native_return_option: true,
        actual_module_link: true,
        same_operation_page: true,
        complete_receipt_only: true,
        refresh: true,
        mobile: true,
        previous_requests_sales_orders_unchanged: true,
        browser_errors: errors,
      },
      null,
      2,
    ),
    { flag: "wx" },
  );
  console.log(
    "PASS returns " +
      (capture ? "HOST capture" : "disposable browser smoke") +
      ": creation, all lines, destination, prepare/ship/receipt, native stock/dates, same page, refresh, Operations and mobile",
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
  if (lookupProduct)
    assert.equal(
      (await request("/admin/products/" + lookupProduct, { method: "DELETE" }))
        .status,
      200,
    );
  await db.end();
}
