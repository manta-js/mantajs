import assert from "node:assert/strict";
import { writeFile, access } from "node:fs/promises";
import { api, database, episode, fixture, base } from "./environment.mjs";
const db = await database(),
  request = await api();
try {
  const health = await fetch(base + "/health");
  assert.equal(health.status, 200);
  const expected = {
      "Warehouse North": 87,
      "Warehouse South": 20,
      "Atlas Centre": 8,
      "Atlas Nord": 0,
    },
    stock = {};
  for (const [name, l] of Object.entries(fixture.locations)) {
    const rows = (
      await db.query(
        "SELECT * FROM inventory_level WHERE inventory_item_id=$1 AND location_id=$2 AND deleted_at IS NULL",
        [fixture.inventory_item_id, l.id],
      )
    ).rows;
    assert.equal(rows.length, 1);
    const v = rows[0];
    assert.equal(Number(v.stocked_quantity), expected[name]);
    assert.equal(Number(v.reserved_quantity), 0);
    stock[name] = { stocked: Number(v.stocked_quantity), reserved: 0 };
  }
  assert.equal(
    (
      await db.query(
        "SELECT count(*) FROM reservation_item WHERE deleted_at IS NULL",
      )
    ).rows[0].count,
    "0",
  );
  const store = fixture.locations["Atlas Centre"].id;
  assert.equal(
    (
      await db.query(
        "SELECT count(*) FROM consignment_stock_count WHERE stock_location_id=$1 AND deleted_at IS NULL",
        [store],
      )
    ).rows[0].count,
    "0",
  );
  const response = await request(
    `/admin/consignment/stores/${store}/operations`,
  );
  assert.equal(response.status, 200);
  const operations = response.data.operations;
  assert.equal(operations.length, 4);
  assert.equal(operations.filter((x) => x.type === "request").length, 2);
  const deposit = operations.find(
      (x) => x.type === "request" && x.status === "approved",
    ),
    rejection = operations.find(
      (x) => x.type === "request" && x.status === "rejected",
    ),
    sale = operations.find((x) => x.type === "sales_report"),
    returned = operations.find((x) => x.type === "return");
  assert.ok(deposit?.shipment?.delivered_at);
  assert.equal(
    deposit.lines.reduce((n, l) => n + l.quantity, 0),
    15,
  );
  assert.ok(rejection);
  assert.ok(returned?.shipment?.delivered_at);
  assert.equal(
    returned.lines.reduce((n, l) => n + l.quantity, 0),
    2,
  );
  assert.equal(sale.status, "validated");
  assert.equal(
    sale.lines.reduce((n, l) => n + l.quantity, 0),
    5,
  );
  assert.equal(
    (await db.query('SELECT count(*) FROM "order" WHERE deleted_at IS NULL'))
      .rows[0].count,
    "1",
  );
  const native = await request(
    `/admin/orders/${sale.order.id}?fields=id,total,currency_code,status,*items,*fulfillments,*payment_collections,*transactions`,
  );
  assert.equal(native.status, 200);
  const o = native.data.order;
  assert.equal(o.total, 400);
  assert.equal(o.currency_code, "eur");
  assert.equal(o.status, "pending");
  assert.equal(o.items[0].quantity, 5);
  assert.equal(o.items[0].unit_price, 80);
  assert.equal(o.fulfillments.length, 0);
  assert.equal(o.payment_collections.length, 0);
  assert.equal(o.transactions.length, 0);
  await assert.rejects(access(episode + "/captures/increment-06"), /ENOENT/);
  const pending = (
    await db.query(
      "SELECT * FROM consignment_stock_effect WHERE applied=false AND deleted_at IS NULL",
    )
  ).rows;
  assert.equal(pending.length, 0);
  const data = {
    at: new Date().toISOString(),
    backend_healthy: true,
    stock,
    reservations: 0,
    atlas_count_absent: true,
    operations: 4,
    deposit_delivered: 15,
    rejected_request_preserved: true,
    return_delivered: 2,
    native_order: {
      quantity: 5,
      unit_price: 80,
      total: 400,
      currency: "eur",
      payment_collections: 0,
      fulfillments: 0,
      transactions: 0,
    },
    pending_effects: 0,
    capture_output_absent: true,
    host_command: "node tests/browser/consignment-counts.mjs --capture",
    capture_not_run: true,
    expected_final_bookkeeping:
      "15 = 5 sold + 2 returned + 1 variance + 7 on hand; North87",
  };
  await writeFile(
    episode + "/preuves/increment-06/final-prerequisites.json",
    JSON.stringify(data, null, 2),
  );
  await writeFile(
    episode + "/.private/increment-06-ready-state.json",
    JSON.stringify({ at: data.at, operations, order: o, stock }, null, 2),
    { mode: 0o600 },
  );
  console.log(
    "PASS final HOST prerequisites: North87/South20/Centre8/Nord0/reservations0; no Atlas Count; deposit15/return2 delivered, approved/rejected histories, same pending Order400 unpaid/unfulfilled; no pending effects; capture output absent; backend healthy9130",
  );
} finally {
  await db.end();
}
