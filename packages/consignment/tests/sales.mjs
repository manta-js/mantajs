import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import { salesFixture } from "../../../tests/consignment/sales-fixtures.mjs";
import {
  database,
  episode,
  fixture,
  api,
  app,
} from "../../../tests/consignment/environment.mjs";
const baseDb = await database(),
  request = await api(),
  checks = [];
async function protectedState() {
  const result = {};
  for (const [name, sql, params] of [
    [
      "levels",
      "SELECT * FROM inventory_level WHERE inventory_item_id=$1 ORDER BY id",
      [fixture.inventory_item_id],
    ],
    ["requests", "SELECT * FROM consignment_request ORDER BY id", []],
    [
      "logistics",
      "SELECT * FROM consignment_logistics_operation ORDER BY id",
      [],
    ],
    ["companies", "SELECT * FROM b2b_company ORDER BY id", []],
  ])
    result[name] = (await baseDb.query(sql, params)).rows;
  return result;
}
const before = await protectedState(),
  f = await salesFixture();
const ok = f.ok;
async function order(id) {
  return ok(
    await request(
      `/admin/orders/${id}?fields=id,total,status,fulfillment_status,payment_status,currency_code,is_draft_order,customer_id,email,*items,*items.detail,*fulfillments,*payment_collections,*shipping_methods,*transactions`,
    ),
  ).order;
}
async function countOrders(id) {
  return (
    await f.db.query(
      `SELECT count(*) FROM "order" WHERE metadata->>'consignment_sales_operation'=$1 AND deleted_at IS NULL`,
      ["consignment:sales:" + id],
    )
  ).rows[0].count;
}
async function quantity(i = 0) {
  return Number(
    (
      await f.db.query(
        "SELECT stocked_quantity FROM inventory_level WHERE inventory_item_id=$1 AND location_id=$2 AND deleted_at IS NULL",
        [f.variants[i].inventory_item_id, f.target.id],
      )
    ).rows[0].stocked_quantity,
  );
}
try {
  const body = f.body(),
    r = await f.create(body);
  assert.equal(r.status, "draft");
  assert.equal(await quantity(), 15);
  assert.ok(r.declarant.name);
  const concurrent = await Promise.all(
    Array.from({ length: 3 }, () => f.validate(r.id)),
  );
  for (const x of concurrent) ok(x);
  const validated = concurrent[0].data.report;
  assert.equal(validated.status, "validated");
  assert.ok(validated.order.id);
  assert.equal(await quantity(), 10);
  assert.equal(await countOrders(body.operation_key), "1");
  const native = await order(validated.order.id);
  assert.equal(native.total, 400);
  assert.equal(native.items.length, 1);
  assert.equal(native.items[0].unit_price, 80);
  assert.equal(native.items[0].quantity, 5);
  assert.equal(native.is_draft_order, false);
  assert.equal(native.customer_id, null);
  assert.ok(!native.email);
  assert.equal(
    native.fulfillment_status,
    "delivered",
    "Validated consignment sales must be already delivered before payment",
  );
  assert.equal(native.payment_status, "not_paid");
  assert.equal(native.fulfillments.length, 1);
  assert.ok(native.fulfillments[0].delivered_at);
  assert.equal(native.payment_collections.length, 0);
  assert.equal(native.shipping_methods.length, 0);
  assert.equal(native.transactions.length, 0);
  checks.push(
    "native price 5 × 80 = 400, delivered unpaid Order, no invented customer/payment/shipping/transactions, concurrent validation one debit",
  );
  assert.equal((await f.create(body)).id, r.id);
  assert.equal(
    (
      await f.post("/admin/consignment/sales-reports", {
        ...body,
        lines: [{ ...body.lines[0], quantity: 4 }],
      })
    ).status,
    409,
  );
  for (const x of [
    { ...f.body(), actor_id: "user_forged" },
    { ...f.body(), company_id: "company_forged" },
    { ...f.body(), unit_price: 1 },
    f.body([0]),
    f.body([1.5]),
    f.body([-1]),
    f.body([1], { period_start: "2026-11-01", period_end: "2026-10-28" }),
    f.body([1], { period_start: "2026-02-30" }),
    f.body([1], { lines: [{ variant_id: "missing", quantity: 1 }] }),
  ])
    assert.ok(
      [400, 404].includes(
        (await f.post("/admin/consignment/sales-reports", x)).status,
      ),
    );
  assert.equal(
    (
      await f.request("/admin/consignment/sales-reports/" + r.id, {
        auth: false,
      })
    ).status,
    401,
  );
  assert.equal(
    (
      await f.request(
        "/admin/consignment/sales-reports/" + r.id + "/validate",
        { method: "POST", body: {}, auth: false },
      )
    ).status,
    401,
  );
  assert.equal(
    (
      await f.post("/admin/consignment/sales-reports/" + r.id + "/validate", {
        actor_id: "forged",
      })
    ).status,
    400,
  );
  checks.push(
    "strict actor/company/price inputs, unauthenticated reads/writes, invalid periods/quantities/variant",
  );
  // Catalog price changes must not reprice an existing correlated native Order.
  ok(
    await f.post(
      `/admin/products/${f.product.id}/variants/${f.variants[0].id}`,
      { prices: [{ currency_code: "eur", amount: 93 }] },
    ),
  );
  assert.equal(ok(await f.validate(r.id)).report.order.total, 400);
  assert.equal(await quantity(), 10);
  checks.push(
    "validated replay before stock checks retains native price snapshot after catalog change",
  );
  const multiBody = f.body([2, 3]);
  const [a, b] = await Promise.all([
    f.create(multiBody),
    f.create({ ...multiBody, lines: multiBody.lines.slice().reverse() }),
  ]);
  assert.equal(a.id, b.id);
  const multi = ok(await f.validate(a.id)).report;
  assert.equal((await order(multi.order.id)).items.length, 2);
  assert.equal(await quantity(), 8);
  assert.equal(await quantity(1), 12);
  checks.push(
    "equivalent reordered concurrent create and multiple native priced lines",
  );
  const insufficient = await f.create(f.body([9]));
  assert.equal((await f.validate(insufficient.id)).status, 400);
  assert.equal(await quantity(), 8);
  assert.equal(
    await countOrders(
      (
        await f.db.query(
          "SELECT operation_key FROM consignment_sales_report WHERE id=$1",
          [insufficient.id],
        )
      ).rows[0].operation_key,
    ),
    "0",
  );
  const missing = await f.create(f.body([1]));
  ok(
    await f.post(
      `/admin/inventory-items/${f.variants[1].inventory_item_id}/location-levels/${f.target.id}`,
      { stocked_quantity: 0 },
    ),
  );
  ok(
    await f.request(
      `/admin/inventory-items/${f.variants[1].inventory_item_id}/location-levels/${f.target.id}`,
      { method: "DELETE" },
    ),
  );
  const missingLine = await f.create(f.body([1, 1]));
  assert.equal((await f.validate(missingLine.id)).status, 400);
  assert.equal(await quantity(), 8);
  ok(
    await f.post(
      `/admin/inventory-items/${f.variants[1].inventory_item_id}/location-levels`,
      { location_id: f.target.id, stocked_quantity: 12 },
    ),
  );
  checks.push(
    "ALL-line missing and insufficient stock refused before native Order/debit",
  );
  // Current store Company must still be the frozen partner, including on replay.
  await f.db.query(
    "UPDATE consignment_company_stock_location SET is_consignment=false WHERE stock_location_id=$1",
    [f.target.id],
  );
  assert.equal((await f.validate(r.id)).status, 404);
  await f.db.query(
    "UPDATE consignment_company_stock_location SET is_consignment=true WHERE stock_location_id=$1",
    [f.target.id],
  );
  checks.push("current store link rechecked");
  const linkTable = (
    await f.db.query(
      "SELECT tablename FROM pg_tables WHERE tablename LIKE '%consignment%order%' AND schemaname='public'",
    )
  ).rows.find((r) => r.tablename.includes("sales")).tablename;
  assert.equal(
    (
      await f.db.query(
        `SELECT count(*) FROM "${linkTable}" WHERE consignment_sales_report_id=$1 AND order_id=$2 AND deleted_at IS NULL`,
        [r.id, native.id],
      )
    ).rows[0].count,
    "1",
  );
  assert.equal(
    (
      await f.db.query(
        "SELECT count(*) FROM reservation_item WHERE inventory_item_id=ANY($1) AND deleted_at IS NULL",
        [f.variants.map((v) => v.inventory_item_id)],
      )
    ).rows[0].count,
    "0",
  );
  checks.push("actual stored Module Link and no extra reservation");
  // Actual own-table persistence failures after native Order creation/link, then
  // after native quantity+metadata receipt, with HTTP retries. No native SQL writes.
  const linkFailureBody = f.body([1]),
    linkFailure = await f.create(linkFailureBody);
  await f.db.query(
    `CREATE FUNCTION p23_sales_fail_link() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.consignment_sales_report_id='${linkFailure.id}' THEN RAISE EXCEPTION 'owned link persistence failure'; END IF; RETURN NEW; END $$; CREATE TRIGGER p23_sales_fail_link BEFORE INSERT ON "${linkTable}" FOR EACH ROW EXECUTE FUNCTION p23_sales_fail_link();`,
  );
  assert.equal((await f.validate(linkFailure.id)).status, 500);
  assert.equal(await countOrders(linkFailureBody.operation_key), "1");
  assert.equal(await quantity(), 8);
  await f.db.query(
    `DROP TRIGGER p23_sales_fail_link ON "${linkTable}"; DROP FUNCTION p23_sales_fail_link()`,
  );
  const linkedAgain = ok(await f.validate(linkFailure.id)).report;
  assert.equal(linkedAgain.status, "validated");
  assert.equal(await countOrders(linkFailureBody.operation_key), "1");
  assert.equal(await quantity(), 7);
  checks.push(
    "actual native Order committed then own link INSERT failure: retry recovers original Order and creates link/debit once",
  );
  const recoveryBody = f.body([1, 1]),
    recovery = await f.create(recoveryBody);
  await f.db.query(
    `CREATE FUNCTION p23_sales_fail_effect_insert() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.operation_id='${recovery.id}' THEN RAISE EXCEPTION 'owned sales effect intent failure'; END IF; RETURN NEW; END $$; CREATE TRIGGER p23_sales_fail_effect_insert BEFORE INSERT ON consignment_stock_effect FOR EACH ROW EXECUTE FUNCTION p23_sales_fail_effect_insert();`,
  );
  assert.equal((await f.validate(recovery.id)).status, 500);
  assert.equal(await countOrders(recoveryBody.operation_key), "1");
  assert.equal(await quantity(), 7);
  await f.db.query(
    "DROP TRIGGER p23_sales_fail_effect_insert ON consignment_stock_effect; DROP FUNCTION p23_sales_fail_effect_insert()",
  );
  // Remove only own stored link: simulates creation before link persistence.
  await f.db.query(
    `DELETE FROM "${linkTable}" WHERE consignment_sales_report_id=$1`,
    [recovery.id],
  );
  await f.db.query(
    `CREATE FUNCTION p23_sales_fail_effect_save() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.operation_id='${recovery.id}' AND NEW.applied THEN RAISE EXCEPTION 'owned sales trace save failure'; END IF; RETURN NEW; END $$; CREATE TRIGGER p23_sales_fail_effect_save BEFORE UPDATE ON consignment_stock_effect FOR EACH ROW EXECUTE FUNCTION p23_sales_fail_effect_save();`,
  );
  assert.equal((await f.validate(recovery.id)).status, 500);
  const afterPartial = await quantity();
  assert.equal(afterPartial, 6);
  assert.equal(await quantity(1), 12);
  await f.db.query(
    "DROP TRIGGER p23_sales_fail_effect_save ON consignment_stock_effect; DROP FUNCTION p23_sales_fail_effect_save()",
  );
  const recovered = ok(await f.validate(recovery.id)).report;
  assert.equal(recovered.status, "validated");
  assert.equal(await quantity(), 6);
  assert.equal(await quantity(1), 11);
  assert.equal(await countOrders(recoveryBody.operation_key), "1");
  ok(await f.validate(recovery.id));
  assert.equal(await quantity(), 6);
  checks.push(
    "actual HTTP500 after native Order/link before effect intent; reconstructed missing owned link; HTTP500 after first native debit before trace; correlation/receipt recover one Order, one link, each debit once",
  );
  // Drain the remaining first-line stock, then fail only the final report save.
  const finalBody = f.body([6]),
    final = await f.create(finalBody);
  await f.db.query(
    `CREATE FUNCTION p23_sales_fail_final() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.id='${final.id}' AND NEW.status='validated' THEN RAISE EXCEPTION 'owned final save failure'; END IF; RETURN NEW; END $$; CREATE TRIGGER p23_sales_fail_final BEFORE UPDATE ON consignment_sales_report FOR EACH ROW EXECUTE FUNCTION p23_sales_fail_final();`,
  );
  assert.equal((await f.validate(final.id)).status, 500);
  assert.equal(await quantity(), 0);
  await f.db.query(
    "DROP TRIGGER p23_sales_fail_final ON consignment_sales_report; DROP FUNCTION p23_sales_fail_final()",
  );
  assert.equal(ok(await f.validate(final.id)).report.status, "validated");
  assert.equal(await quantity(), 0);
  assert.equal(await countOrders(finalBody.operation_key), "1");
  ok(await f.validate(final.id));
  checks.push(
    "actual failure after ALL stock receipts before final status: pending report completes at zero stock before availability, replay remains zero",
  );
  // Owned persisted intent before native write; changed fingerprint fails closed.
  const ambiguityBody = f.body([1], {
      lines: [{ variant_id: f.variants[1].id, quantity: 1 }],
    }),
    ambiguous = await f.create(ambiguityBody);
  const l = (
    await f.db.query(
      "SELECT * FROM inventory_level WHERE inventory_item_id=$1 AND location_id=$2 AND deleted_at IS NULL",
      [f.variants[1].inventory_item_id, f.target.id],
    )
  ).rows[0];
  const evidence = {
    item: l.inventory_item_id,
    location: f.target.id,
    delta: -1,
    before: JSON.stringify({
      stock: Number(l.stocked_quantity),
      reserved: Number(l.reserved_quantity),
      metadata: l.metadata || null,
      updated_at: new Date(l.updated_at).toISOString(),
    }),
    after: Number(l.stocked_quantity) - 1,
  };
  await f.db.query(
    "INSERT INTO consignment_stock_effect(id,effect_key,operation_id,evidence) VALUES($1,$2,$3,$4)",
    [
      "ceff_test_" + crypto.randomUUID(),
      "consignment:sales:" +
        ambiguityBody.operation_key +
        ":sale:" +
        l.inventory_item_id,
      ambiguous.id,
      JSON.stringify(evidence),
    ],
  );
  ok(
    await f.post(
      `/admin/inventory-items/${l.inventory_item_id}/location-levels/${f.target.id}`,
      { stocked_quantity: 19 },
    ),
  );
  const blocked = await f.validate(ambiguous.id);
  assert.equal(blocked.status, 400);
  assert.match(blocked.data.message, /Inventory changed during recovery/);
  assert.equal(await quantity(1), 19);
  const afterAmbiguity = (
    await f.db.query(
      "SELECT metadata FROM inventory_level WHERE inventory_item_id=$1 AND location_id=$2 AND deleted_at IS NULL",
      [l.inventory_item_id, f.target.id],
    )
  ).rows[0];
  assert.deepEqual(afterAmbiguity.metadata, l.metadata);
  checks.push(
    "reconstructed pending intent plus unrelated native stock change with receipts preserved fails closed without overwrite",
  );
  const intentBody = f.body([1], {
      lines: [{ variant_id: f.variants[1].id, quantity: 1 }],
    }),
    intent = await f.create(intentBody);
  const unchanged = (
    await f.db.query(
      "SELECT * FROM inventory_level WHERE inventory_item_id=$1 AND location_id=$2 AND deleted_at IS NULL",
      [l.inventory_item_id, f.target.id],
    )
  ).rows[0];
  await f.db.query(
    "INSERT INTO consignment_stock_effect(id,effect_key,operation_id,evidence) VALUES($1,$2,$3,$4)",
    [
      "ceff_test_" + crypto.randomUUID(),
      "consignment:sales:" +
        intentBody.operation_key +
        ":sale:" +
        l.inventory_item_id,
      intent.id,
      JSON.stringify({
        ...evidence,
        before: JSON.stringify({
          stock: 19,
          reserved: 0,
          metadata: unchanged.metadata,
          updated_at: new Date(unchanged.updated_at).toISOString(),
        }),
        after: 18,
      }),
    ],
  );
  ok(await f.validate(intent.id));
  assert.equal(await quantity(1), 18);
  ok(await f.validate(intent.id));
  assert.equal(await quantity(1), 18);
  checks.push(
    "reconstructed durable intent before missing native write with unchanged fingerprint applies once",
  );
  ok(
    await f.post(
      `/admin/products/${f.product.id}/variants/${f.variants[1].id}`,
      { manage_inventory: false },
    ),
  );
  assert.equal(
    (
      await f.post(
        "/admin/consignment/sales-reports",
        f.body([1], { lines: [{ variant_id: f.variants[1].id, quantity: 1 }] }),
      )
    ).status,
    400,
  );
  assert.equal(
    (
      await f.post(
        "/admin/consignment/sales-reports",
        f.body([1], {
          lines: [
            { variant_id: f.variants[1].id, quantity: 1 },
            { variant_id: f.variants[1].id, quantity: 1 },
          ],
        }),
      )
    ).status,
    400,
  );
  checks.push("unmanaged and duplicate variant lines refused");
  for (const l of (await f.levels()).filter(
    (l) => l.location_id !== f.target.id,
  )) {
    assert.equal(l.stocked_quantity, l.location_id === f.source.id ? 100 : 0);
    assert.equal(l.reserved_quantity, 0);
  }
  checks.push(
    "unrelated source/other-location quantities exact and unreserved",
  );
  const operations = ok(
    await request(`/admin/consignment/stores/${f.target.id}/operations`),
  );
  assert.ok(operations.operations.some((o) => o.type === "sales_report"));
  const store = ok(
    await request("/admin/consignment/stores/" + f.target.id),
  ).store;
  assert.deepEqual(store.last_sales_period, {
    start: f.body().period_start,
    end: f.body().period_end,
  });
  checks.push("aggregate Operations and header period");
} catch (e) {
  console.error(e);
  throw e;
} finally {
  const table = (
    await f.db.query(
      "SELECT tablename FROM pg_tables WHERE tablename LIKE '%consignment%order%' AND schemaname='public'",
    )
  ).rows.find((r) => r.tablename.includes("sales"))?.tablename;
  if (table)
    await f.db.query(
      `DROP TRIGGER IF EXISTS p23_sales_fail_link ON "${table}"; DROP FUNCTION IF EXISTS p23_sales_fail_link()`,
    );
  await f.db.query(
    "DROP TRIGGER IF EXISTS p23_sales_fail_final ON consignment_sales_report; DROP FUNCTION IF EXISTS p23_sales_fail_final(); DROP TRIGGER IF EXISTS p23_sales_fail_effect_insert ON consignment_stock_effect; DROP FUNCTION IF EXISTS p23_sales_fail_effect_insert(); DROP TRIGGER IF EXISTS p23_sales_fail_effect_save ON consignment_stock_effect; DROP FUNCTION IF EXISTS p23_sales_fail_effect_save()",
  );
  await f.cleanup();
  assert.deepEqual(await protectedState(), before);
  await baseDb.end();
}
for (const kind of [
  "create",
  "link",
  "fulfillment",
  "shipment",
  "delivery",
  "legacy",
]) {
  const probe = await salesFixture();
  try {
    const report = await probe.create(probe.body([1, 2]));
    const fault = spawnSync(
      process.execPath,
      [
        app + "/node_modules/@medusajs/cli/cli.js",
        "exec",
        "./src/scripts/verify-sales-delivery-recovery.js",
      ],
      {
        cwd: app,
        encoding: "utf8",
        env: {
          ...process.env,
          CONSIGNMENT_DELIVERY_REPORT: report.id,
          CONSIGNMENT_DELIVERY_FAULT: kind,
          MEDUSA_DISABLE_TELEMETRY: "true",
        },
      },
    );
    assert.equal(fault.status, 0, fault.stdout + fault.stderr);
    if (kind === "legacy") {
      await probe.db.query(
        "UPDATE consignment_sales_report SET status='validated', validated_at=now(), plan=plan-'delivery' WHERE id=$1",
        [report.id],
      );
    }
    const debited = await probe.levels();
    for (const [i, variant] of probe.variants.entries()) {
      assert.equal(
        debited.find(
          (l) =>
            l.inventory_item_id === variant.inventory_item_id &&
            l.location_id === probe.target.id,
        ).stocked_quantity,
        15 - (i + 1),
      );
      assert.equal(
        debited.find(
          (l) =>
            l.inventory_item_id === variant.inventory_item_id &&
            l.location_id === probe.source.id,
        ).stocked_quantity,
        100,
      );
    }
    const saved = probe.ok(await probe.validate(report.id)).report;
    const delivered = await order(saved.order.id);
    assert.equal(delivered.fulfillment_status, "delivered");
    assert.equal(delivered.payment_status, "not_paid");
    assert.equal(delivered.fulfillments.length, 1);
    assert.ok(delivered.fulfillments[0].delivered_at);
    for (const item of delivered.items)
      for (const field of [
        "fulfilled_quantity",
        "shipped_quantity",
        "delivered_quantity",
      ])
        assert.equal(Number(item.detail[field]), Number(item.quantity));
    const replay = await Promise.all(
      Array.from({ length: 3 }, () => probe.validate(report.id)),
    );
    for (const r of replay)
      assert.equal(probe.ok(r).report.order.id, saved.order.id);
    const reread = await order(saved.order.id);
    assert.deepEqual(reread.fulfillments, delivered.fulfillments);
    assert.deepEqual(reread.items, delivered.items);
    assert.deepEqual(await probe.levels(), debited);
    const collection = probe.ok(
      await probe.post("/admin/payment-collections", {
        order_id: saved.order.id,
        amount: delivered.total,
      }),
    ).payment_collection;
    probe.ok(
      await probe.post(
        `/admin/payment-collections/${collection.id}/mark-as-paid`,
        { order_id: saved.order.id },
      ),
    );
    probe.ok(await probe.validate(report.id));
    const paid = await order(saved.order.id);
    assert.equal(paid.fulfillment_status, "delivered");
    assert.equal(paid.payment_status, "captured");
    assert.deepEqual(paid.fulfillments, delivered.fulfillments);
    assert.deepEqual(await probe.levels(), debited);
    checks.push(
      `lost response after native ${kind} commit: one delivered Order/Fulfillment, exact native quantities, unchanged stock on concurrent retry and manual payment`,
    );
  } finally {
    await probe.cleanup();
  }
}
await writeFile(
  episode +
    "/preuves/" +
    (process.env.CONSIGNMENT_PROOF_INCREMENT || "increment-06") +
    "/" +
    (process.env.CONSIGNMENT_SALES_PROOF || "sales-http") +
    ".json",
  JSON.stringify(
    {
      at: new Date().toISOString(),
      checks,
      atlas_and_unrelated_unchanged: true,
      count_guard:
        "Real validated Count cutoff verified separately by counts.mjs",
    },
    null,
    2,
  ),
);
console.log(
  "PASS sales HTTP/native checks: " +
    checks.length +
    " groups; Atlas unchanged",
);
