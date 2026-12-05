import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import { salesFixture } from "../../../tests/consignment/sales-fixtures.mjs";
import { episode, fixture } from "../../../tests/consignment/environment.mjs";
const red = process.argv.includes("--red"),
  f = await salesFixture(),
  checks = [];
let apiKey;
const protectedBefore = (
  await f.db.query(
    "SELECT * FROM inventory_level WHERE inventory_item_id=$1 ORDER BY id",
    [fixture.inventory_item_id],
  )
).rows;
const requestsBefore = (
  await f.db.query("SELECT * FROM consignment_request ORDER BY id")
).rows;
async function catalog() {
  return f.ok(
    await f.request(`/admin/products/${f.product.id}?fields=id,*variants`),
  ).product.variants;
}
async function associated(location) {
  return Number(
    (
      await f.db.query(
        "SELECT count(*) FROM sales_channel_stock_location WHERE stock_location_id=$1 AND sales_channel_id=$2 AND deleted_at IS NULL",
        [location, f.channel],
      )
    ).rows[0].count,
  );
}
async function orders(key) {
  return Number(
    (
      await f.db.query(
        `SELECT count(*) FROM "order" WHERE metadata->>'consignment_sales_operation'=$1 AND deleted_at IS NULL`,
        ["consignment:sales:" + key],
      )
    ).rows[0].count,
  );
}
try {
  for (const v of f.variants)
    f.ok(
      await f.post(
        `/admin/inventory-items/${v.inventory_item_id}/location-levels/${f.source.id}`,
        { stocked_quantity: 0 },
      ),
    );
  assert.ok(
    (await catalog()).every((v) => v.manage_inventory && !v.allow_backorder),
  );
  assert.equal(await associated(f.target.id), 0);
  assert.equal(await associated(f.source.id), 0);
  const body = f.body(),
    report = await f.create(body),
    response = await f.validate(report.id);
  if (red) {
    // Installed native workflow already accepts this no-association shape. Record
    // it honestly; the associated-zero-stock case below is the actual failure.
    f.ok(response);
    assert.equal(response.data.report.order.total, 400);
    assert.equal(await orders(body.operation_key), 1);
    assert.equal(
      (await f.levels()).find(
        (l) =>
          l.inventory_item_id === f.variants[0].inventory_item_id &&
          l.location_id === f.target.id,
      ).stocked_quantity,
      10,
    );
    await writeFile(
      episode +
        "/preuves/increment-06/review-no-association-characterization.json",
      JSON.stringify(
        {
          at: new Date().toISOString(),
          before_correction: true,
          native_http_status: 200,
          store_before: 15,
          store_after: 10,
          web_stock: 0,
          no_relevant_association: true,
          native_total: 400,
          orders: 1,
        },
        null,
        2,
      ),
      { flag: "wx" },
    );
    f.ok(
      await f.post(`/admin/stock-locations/${f.source.id}/sales-channels`, {
        add: [f.channel],
      }),
    );
    const zeroBody = f.body([5], {
        lines: [{ variant_id: f.variants[1].id, quantity: 5 }],
      }),
      zero = await f.create(zeroBody),
      failed = await f.validate(zero.id);
    assert.equal(failed.status, 400);
    assert.match(
      failed.data.message,
      /not associated with any stock location|does not have the required inventory/,
    );
    assert.equal(await orders(zeroBody.operation_key), 0);
    assert.equal(
      (await f.levels()).find(
        (l) =>
          l.inventory_item_id === f.variants[1].inventory_item_id &&
          l.location_id === f.target.id,
      ).stocked_quantity,
      15,
    );
    checks.push({
      scenario: "store15 sale5 associated web warehouse0",
      expected_status: 200,
      actual_status: failed.status,
      native_error: "native channel inventory insufficient",
      orders_created: 0,
      store_after: 15,
    });
  } else {
    f.ok(response);
    const reportAfter = response.data.report;
    const native = f.ok(
      await f.request(
        `/admin/orders/${reportAfter.order.id}?fields=id,total,fulfillment_status,currency_code,is_draft_order,*items,*fulfillments,*payment_collections,*shipping_methods,*transactions`,
      ),
    ).order;
    assert.equal(native.total, 400);
    assert.equal(native.currency_code, "eur");
    assert.equal(native.is_draft_order, false);
    assert.equal(native.items[0].unit_price, 80);
    assert.equal(native.items[0].quantity, 5);
    assert.equal(native.fulfillment_status, "delivered");
    assert.equal(native.fulfillments.length, 1);
    assert.ok(native.fulfillments[0].delivered_at);
    for (const key of [
      "payment_collections",
      "shipping_methods",
      "transactions",
    ])
      assert.equal(native[key].length, 0);
    assert.equal(await orders(body.operation_key), 1);
    f.ok(await f.validate(report.id));
    assert.equal(await orders(body.operation_key), 1);
    checks.push({
      scenario: "store15 sale5 web0 no relevant warehouse association",
      actual_status: 200,
      orders_created: 1,
      store_after: 10,
      native_total: 400,
      native_unit_price: 80,
      replay_once: true,
    });
    // Second variant: warehouse is now web-associated but has exactly zero stock.
    f.ok(
      await f.post(`/admin/stock-locations/${f.source.id}/sales-channels`, {
        add: [f.channel],
      }),
    );
    assert.equal(await associated(f.source.id), 1);
    const secondBody = f.body([5], {
        lines: [{ variant_id: f.variants[1].id, quantity: 5 }],
      }),
      second = await f.create(secondBody);
    const result = f.ok(await f.validate(second.id)).report;
    assert.equal(Number(result.order.total), 400);
    assert.equal(await orders(secondBody.operation_key), 1);
    const badBody = f.body([11]),
      bad = await f.create(badBody),
      badResponse = await f.validate(bad.id);
    assert.equal(badResponse.status, 400);
    assert.match(
      badResponse.data.message,
      /Insufficient available inventory at the consignment store/,
    );
    assert.equal(await orders(badBody.operation_key), 0);
    const levels = await f.levels();
    for (const l of levels) {
      assert.equal(l.stocked_quantity, l.location_id === f.target.id ? 10 : 0);
      assert.equal(l.reserved_quantity, 0);
    }
    assert.equal(await associated(f.target.id), 0);
    assert.ok((await catalog()).every((v) => !v.allow_backorder));
    assert.equal(
      (
        await f.db.query(
          "SELECT count(*) FROM reservation_item WHERE inventory_item_id=ANY($1) AND deleted_at IS NULL",
          [f.variants.map((v) => v.inventory_item_id)],
        )
      ).rows[0].count,
      "0",
    );
    checks.push({
      scenario: "web-associated warehouse0 store15 sale5",
      native_total: 400,
      store_after: 10,
      web_after: 0,
      store_not_web_linked: true,
      catalog_backorder: false,
      reservations: 0,
    });
    checks.push({
      scenario: "insufficient store10 sale11 with item override",
      actual_status: 400,
      orders_created: 0,
      store_after: 10,
    });
    // A normal native web cart, without the explicit server-side Order override,
    // must STILL reject this catalog variant with zero online availability.
    apiKey = f.ok(
      await f.post("/admin/api-keys", { title: f.prefix, type: "publishable" }),
    ).api_key;
    f.ok(
      await f.post(`/admin/api-keys/${apiKey.id}/sales-channels`, {
        add: [f.channel],
      }),
    );
    const headers = { "x-publishable-api-key": apiKey.token };
    const cart = f.ok(
      await f.request("/store/carts", {
        method: "POST",
        auth: false,
        headers,
        body: { region_id: fixture.region_id, sales_channel_id: f.channel },
      }),
    ).cart;
    const cartAdd = await f.request(`/store/carts/${cart.id}/line-items`, {
      method: "POST",
      auth: false,
      headers,
      body: { variant_id: f.variants[0].id, quantity: 5 },
    });
    assert.equal(cartAdd.status, 400);
    assert.match(cartAdd.data.message, /inventory|stock/i);
    assert.equal(
      (await f.levels()).find(
        (l) =>
          l.inventory_item_id === f.variants[0].inventory_item_id &&
          l.location_id === f.target.id,
      ).stocked_quantity,
      10,
    );
    checks.push({
      scenario: "unchanged ordinary native web cart with zero web stock",
      actual_status: 400,
      store_after: 10,
    });
  }
  assert.deepEqual(
    (
      await f.db.query(
        "SELECT * FROM inventory_level WHERE inventory_item_id=$1 ORDER BY id",
        [fixture.inventory_item_id],
      )
    ).rows,
    protectedBefore,
  );
  assert.deepEqual(
    (await f.db.query("SELECT * FROM consignment_request ORDER BY id")).rows,
    requestsBefore,
  );
  await writeFile(
    episode +
      "/preuves/increment-06/" +
      (process.env.CONSIGNMENT_EMPTY_WEB_PROOF ||
        `review-empty-web-${red ? "red" : "green"}-${Date.now()}`) +
      ".json",
    JSON.stringify(
      {
        at: new Date().toISOString(),
        phase: red ? "before correction" : "after correction",
        checks,
        original_atlas_and_requests_unchanged: true,
      },
      null,
      2,
    ),
    { flag: "wx" },
  );
  console.log(
    "PASS empty-web " +
      (red
        ? "observed actual HTTP RED"
        : "HTTP/native GREEN + ordinary web-cart control"),
  );
} finally {
  try {
    if (apiKey) {
      f.ok(await f.post(`/admin/api-keys/${apiKey.id}/revoke`));
      f.ok(
        await f.request("/admin/api-keys/" + apiKey.id, { method: "DELETE" }),
      );
    }
  } finally {
    await f.cleanup();
  }
}
