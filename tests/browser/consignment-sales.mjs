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
import { salesFixture } from "../consignment/sales-fixtures.mjs";
const capture = process.argv.includes("--capture");
assert.ok(process.argv.slice(2).every((a) => a === "--capture"));
const stamp = Date.now(),
  out = path.join(
    episode,
    capture
      ? "captures/increment-04"
      : `preuves/increment-04/sales-browser-${stamp}`,
  );
await mkdir(out, { recursive: false });
const request = await api(),
  db = await database(),
  shots = [],
  errors = [],
  today = new Date().toISOString().slice(0, 10);
let owned, store, source, item, variant, productSearch, reportId, orderId;
async function checkpoint() {
  const data = {};
  for (const table of [
    "consignment_request",
    "consignment_request_line",
    "consignment_logistics_operation",
    "consignment_sales_report",
    "consignment_sales_report_line",
    "consignment_stock_effect",
    "fulfillment",
    "inventory_level",
    "reservation_item",
    "order",
  ])
    data[table] = (await db.query(`SELECT * FROM "${table}" ORDER BY id`)).rows;
  return data;
}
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
const checkpointPrefix = `increment-04-${capture ? "capture" : stamp}`;
await writeFile(
  path.join(episode, ".private", checkpointPrefix + "-before.json"),
  JSON.stringify(await checkpoint(), null, 2),
  { flag: "wx", mode: 0o600 },
);
const beforeFixture = {};
for (const [name, l] of Object.entries(fixture.locations))
  beforeFixture[name] = await level(fixture.inventory_item_id, l.id);
let requestsBefore = (
  await db.query("SELECT * FROM consignment_request ORDER BY id")
).rows;
let fulfillmentsBefore = (
  await db.query("SELECT * FROM fulfillment ORDER BY id")
).rows;
if (capture) {
  assert.deepEqual(beforeFixture, {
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
  store = (await request("/admin/consignment/stores")).data.stores.find(
    (s) => s.name === "Atlas Centre" && s.company.name === "Atlas",
  );
  assert.ok(store);
  assert.equal(
    (
      await db.query(
        "SELECT count(*) FROM consignment_sales_report WHERE stock_location_id=$1 AND deleted_at IS NULL",
        [store.id],
      )
    ).rows[0].count,
    "0",
  );
  source = fixture.locations["Warehouse North"];
  item = fixture.inventory_item_id;
  variant = { id: fixture.variant_id, title: "42" };
  productSearch = "Basket Runner";
} else {
  owned = await salesFixture("sales-browser");
  // Real received request beside the sale: populate a disposable store through
  // native logistics. No Atlas operation or stock is touched.
  const v = owned.variants[0];
  owned.ok(
    await owned.post(
      `/admin/inventory-items/${v.inventory_item_id}/location-levels/${owned.target.id}`,
      { stocked_quantity: 0 },
    ),
  );
  const req = owned.ok(
    await owned.post("/admin/consignment/requests", {
      stock_location_id: owned.target.id,
      operation_key: crypto.randomUUID(),
      lines: [{ variant_id: v.id, quantity: 15 }],
    }),
    201,
  ).request;
  owned.owned.push(req.id);
  for (const action of ["submit", "approve", "prepare", "ship", "receive"])
    owned.ok(
      await owned.action(
        req.id,
        action,
        action === "prepare" ? { source_location_id: owned.source.id } : {},
      ),
    );
  owned.deliveredRequestId = req.id;
  requestsBefore = (
    await db.query("SELECT * FROM consignment_request ORDER BY id")
  ).rows;
  fulfillmentsBefore = (await db.query("SELECT * FROM fulfillment ORDER BY id"))
    .rows;
  store = { ...owned.target, company: owned.company };
  source = owned.source;
  item = owned.variants[0].inventory_item_id;
  variant = owned.variants[0];
  productSearch = owned.prefix;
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
  await page.waitForTimeout(capture ? 900 : 150);
  await page.screenshot({
    path: path.join(out, name + ".png"),
    fullPage: true,
    animations: "disabled",
  });
  shots.push(name + ".png");
}
async function current() {
  const r = await request("/admin/consignment/sales-reports/" + reportId);
  assert.equal(r.status, 200);
  return r.data.report;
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
  await page.goto(base + "/app/consignment/stores/" + store.id);
  await page.getByRole("button", { name: "Actions", exact: true }).click();
  await page
    .getByRole("menuitem", { name: "Record sales", exact: true })
    .waitFor();
  await shot("01-store-action-menu");
  await page
    .getByRole("menuitem", { name: "Record sales", exact: true })
    .click();
  await page
    .getByRole("heading", { name: "Record sales", exact: true })
    .waitFor();
  await expect(
    page.getByLabel("Period start (UTC)", { exact: true }),
  ).toHaveValue(today);
  await expect(
    page.getByLabel("Period end (UTC)", { exact: true }),
  ).toHaveValue(today);
  await page.getByLabel("Search variants", { exact: true }).fill(productSearch);
  await page.getByRole("button", { name: new RegExp(variant.title) }).click();
  await page.getByLabel("Quantity", { exact: true }).fill("5");
  await page.getByRole("button", { name: "Add line", exact: true }).click();
  await shot("02-contextual-sales-form");
  let lostBody, retryBody, lostId;
  if (!capture)
    await page.route("**/admin/consignment/sales-reports", async (route) => {
      if (route.request().method() !== "POST") return route.continue();
      const body = route.request().postDataJSON();
      if (!lostBody) {
        lostBody = body;
        const upstream = await route.fetch();
        assert.equal(upstream.status(), 201);
        lostId = (await upstream.json()).report.id;
        owned.reports.push(lostId);
        await route.abort("failed");
      } else {
        retryBody = body;
        await route.continue();
      }
    });
  await page
    .getByRole("button", { name: "Save sales report", exact: true })
    .click();
  if (!capture) {
    await page.getByRole("alert").waitFor();
    await page
      .getByRole("button", { name: "Save sales report", exact: true })
      .click();
  }
  await page.waitForURL(/\/consignment\/operations\/csale_/);
  reportId = page.url().split("/").pop();
  if (!capture) {
    assert.deepEqual(retryBody, lostBody);
    assert.equal(reportId, lostId);
    await page.unroute("**/admin/consignment/sales-reports");
  }
  if (owned) owned.reports.push(reportId);
  const operationURL = page.url();
  await page
    .getByRole("heading", { name: "Sales report", exact: true })
    .waitFor();
  await page.getByText("Draft", { exact: true }).waitFor();
  assert.equal((await current()).status, "draft");
  assert.deepEqual(await level(item, store.id), { stocked: 15, reserved: 0 });
  await shot("03-draft-operation");
  await page.getByRole("button", { name: "Validate", exact: true }).click();
  await page.getByRole("alertdialog").waitFor();
  await expect(page.getByRole("alertdialog")).toContainText(today);
  await expect(page.getByRole("alertdialog")).toContainText("× 5");
  await shot("04-period-lines-confirmation");
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Confirm validation", exact: true })
    .click();
  await page.getByRole("link", { name: "View order", exact: true }).waitFor();
  assert.equal(page.url(), operationURL);
  const r = await current();
  assert.equal(r.status, "validated");
  assert.equal(Number(r.order.total), 400);
  orderId = r.order.id;
  assert.deepEqual(await level(item, store.id), { stocked: 10, reserved: 0 });
  assert.deepEqual(await level(item, source.id), { stocked: 85, reserved: 0 });
  await shot("05-validated-sales-report");
  await page.reload();
  await page.getByRole("link", { name: "View order", exact: true }).waitFor();
  assert.equal((await current()).order.id, orderId);
  await shot("06-refreshed-report");
  await page.getByRole("link", { name: "View order", exact: true }).click();
  await page.waitForURL("**/app/orders/" + orderId);
  await page
    .getByText(/400[.,]00/)
    .first()
    .waitFor();
  await shot("07-native-order-five-at-eighty");
  const native = (
    await request(
      `/admin/orders/${orderId}?fields=id,total,status,fulfillment_status,payment_status,currency_code,is_draft_order,customer_id,email,*items,*fulfillments,*payment_collections,*shipping_methods,*transactions`,
    )
  ).data.order;
  assert.ok(native);
  assert.equal(native.total, 400);
  assert.equal(native.items.length, 1);
  assert.equal(native.items[0].variant_id, variant.id);
  assert.equal(native.items[0].quantity, 5);
  assert.equal(native.items[0].unit_price, 80);
  assert.equal(native.fulfillment_status, "delivered");
  assert.equal(native.payment_status, "not_paid");
  assert.equal(native.fulfillments.length, 1);
  assert.ok(native.fulfillments[0].delivered_at);
  await page.getByText("Delivered", { exact: true }).first().waitFor();
  for (const key of ["payment_collections", "shipping_methods", "transactions"])
    assert.equal(native[key].length, 0);
  // No metadata/debug panel is opened; native screen remains unmodified.
  assert.ok(
    !(await page.locator("body").innerText()).includes(
      "consignment_sales_operation",
    ),
  );
  await page.goto(
    base + "/app/consignment/stores/" + store.id + "?tab=operations",
  );
  await page.getByRole("link", { name: "Sales report", exact: true }).waitFor();
  await page.getByRole("cell", { name: "Validated", exact: true }).waitFor();
  await expect(
    page.getByText("Last sales period:", { exact: false }),
  ).toContainText(today);
  const salesRow = page.getByRole("row").filter({
    has: page.getByRole("link", { name: "Sales report", exact: true }),
  });
  await expect(salesRow).toContainText("Validated");
  await expect(
    salesRow.getByRole("link", { name: "Sales report", exact: true }),
  ).toHaveAttribute("href", "/app/consignment/operations/" + reportId);
  const requestRows = page
    .getByRole("row")
    .filter({ has: page.getByRole("link", { name: "Request", exact: true }) });
  const receivedRow = requestRows.filter({
    has: page.getByRole("cell", { name: "Received", exact: true }),
  });
  await expect(receivedRow).toHaveCount(1);
  await expect(receivedRow).toContainText("15");
  const requestHref = await receivedRow
    .getByRole("link", { name: "Request", exact: true })
    .getAttribute("href");
  assert.ok(requestHref?.includes("/consignment/operations/creq_"));
  await shot("08-operations-and-last-period");
  await receivedRow.getByRole("link", { name: "Request", exact: true }).click();
  await page
    .getByRole("heading", { name: "Consignment request", exact: true })
    .waitFor();
  await page.getByText("Complete receipt confirmed", { exact: true }).waitFor();
  await page.getByRole("link", { name: "Back to store", exact: true }).click();
  await page.getByRole("link", { name: "Sales report", exact: true }).click();
  await page.waitForURL(operationURL);
  await page.getByRole("link", { name: "View order", exact: true }).waitFor();
  await page.getByRole("link", { name: "Back to store", exact: true }).click();

  await page.getByRole("tab", { name: "Stock", exact: true }).click();
  await page.getByRole("cell", { name: "10", exact: true }).waitFor();
  await shot("09-store-stock-ten");
  await page.reload();
  await page.getByRole("cell", { name: "10", exact: true }).waitFor();
  await page.setViewportSize({ width: 390, height: 844 });
  await shot("10-mobile-store-stock");
  await page.goto(operationURL);
  await page.getByRole("link", { name: "View order", exact: true }).waitFor();
  await shot("11-mobile-report");
  assert.ok(
    !/csale_|csline_|ceff_|consignment_sales_operation|variant_|bcomp_/.test(
      await page.locator("body").innerText(),
    ),
  );
  await page.getByRole("link", { name: "View order", exact: true }).click();
  await page.waitForURL("**/app/orders/" + orderId);
  await page
    .getByText(/400[.,]00/)
    .first()
    .waitFor();
  await shot("12-mobile-native-order");
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto(base + "/app/consignment");
  const row = page
    .getByRole("row")
    .filter({ has: page.getByRole("link", { name: store.name, exact: true }) });
  await expect(row).toContainText(today);
  await shot("13-store-list-last-period");
  await page.goto(base + "/app/inventory/" + item);
  await page
    .getByText(source.name || "Warehouse North", { exact: true })
    .first()
    .waitFor();
  await shot("14-native-stock-source-unchanged");
  const key = (
    await db.query(
      "SELECT operation_key FROM consignment_sales_report WHERE id=$1",
      [reportId],
    )
  ).rows[0].operation_key;
  assert.equal(
    (
      await db.query(
        `SELECT count(*) FROM "order" WHERE metadata->>'consignment_sales_operation'=$1 AND deleted_at IS NULL`,
        ["consignment:sales:" + key],
      )
    ).rows[0].count,
    "1",
  );
  const linkTable = (
    await db.query(
      "SELECT tablename FROM pg_tables WHERE tablename LIKE '%consignment%order%' AND schemaname='public'",
    )
  ).rows.find((r) => r.tablename.includes("sales")).tablename;
  assert.equal(
    (
      await db.query(
        `SELECT count(*) FROM "${linkTable}" WHERE consignment_sales_report_id=$1 AND order_id=$2 AND deleted_at IS NULL`,
        [reportId, orderId],
      )
    ).rows[0].count,
    "1",
  );
  for (const [name, l] of Object.entries(fixture.locations))
    assert.deepEqual(
      await level(fixture.inventory_item_id, l.id),
      capture && name === "Atlas Centre"
        ? { stocked: 10, reserved: 0 }
        : beforeFixture[name],
    );
  assert.deepEqual(
    (await db.query("SELECT * FROM consignment_request ORDER BY id")).rows,
    requestsBefore,
  );
  assert.deepEqual(
    (
      await db.query("SELECT * FROM fulfillment WHERE id <> $1 ORDER BY id", [
        native.fulfillments[0].id,
      ])
    ).rows,
    fulfillmentsBefore,
  );
  assert.deepEqual(errors, []);
  await writeFile(
    path.join(episode, ".private", checkpointPrefix + "-after.json"),
    JSON.stringify(await checkpoint(), null, 2),
    { flag: "wx", mode: 0o600 },
  );
  await writeFile(
    path.join(episode, ".private", checkpointPrefix + "-owned.json"),
    JSON.stringify(
      {
        episode,
        report_id: reportId,
        order_id: orderId,
        store_id: store.id,
        item_id: item,
        variant_id: variant.id,
        operation_key: key,
      },
      null,
      2,
    ),
    { flag: "wx", mode: 0o600 },
  );
  await writeFile(
    path.join(out, "result.json"),
    JSON.stringify(
      {
        at: new Date().toISOString(),
        mode: capture ? "capture" : "smoke",
        period: { start: today, end: today, inclusive_utc: true },
        native_total: 400,
        currency: "eur",
        quantity: 5,
        native_unit_price: 80,
        store_after: 10,
        source_unchanged: true,
        one_order: true,
        stored_order_link: true,
        no_extra_payment_shipping_reservation: true,
        mixed_received_request_validated_sales_links: true,
        same_operation_confirmation: true,
        stable_ui_key_lost_response_retry: !capture,
        refresh: true,
        last_period_header_and_list: true,
        mobile: true,
        requests_logistics_preserved: true,
        screenshots: shots,
        browser_errors: errors,
      },
      null,
      2,
    ),
    { flag: "wx" },
  );
  console.log(
    "PASS sales browser " +
      (capture ? "HOST capture" : "disposable smoke") +
      ": form, confirmation, native Order400, stock10, source intact, period/list, desktop/mobile",
  );
} catch (e) {
  await page.screenshot({
    path: path.join(out, "failure.png"),
    fullPage: true,
  });
  await writeFile(
    path.join(out, "failure.txt"),
    await page.locator("body").innerText(),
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
