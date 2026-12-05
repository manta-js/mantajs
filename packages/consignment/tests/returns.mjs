import assert from "node:assert/strict";
import { writeFile, readFile } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { returnsFixture } from "../../../tests/consignment/returns-fixtures.mjs";
import { episode, root } from "../../../tests/consignment/environment.mjs";
const t = await returnsFixture("returns-http"),
  { db, ok, post, request, action, variants, target, source, other } = t;
const checks = [],
  check = (s) => {
    checks.push(s);
    console.log("PASS", s);
  };
const snapshot = async () =>
  (
    await db.query(
      "SELECT * FROM inventory_level WHERE inventory_item_id<>ALL($1) ORDER BY id",
      [variants.map((v) => v.inventory_item_id)],
    )
  ).rows;
const baseline = await snapshot();
const nativeHistory = async () => {
  const result = {};
  for (const table of [
    "order",
    "return",
    "refund",
    "payment",
    "payment_capture",
    "consignment_request",
    "consignment_sales_report",
  ]) {
    if (
      (await db.query("select to_regclass($1) reg", [`public.${table}`]))
        .rows[0].reg
    )
      result[table] = (
        await db.query(`SELECT * FROM "${table}" ORDER BY id`)
      ).rows;
  }
  return result;
};
const history = await nativeHistory();
const key = (id) => `consignment:return:${id}`;
async function verify(storeQty, storeReserved, warehouseQty) {
  const levels = await t.levels();
  for (let i = 0; i < 2; i++) {
    const at = (id) =>
      levels.find(
        (l) =>
          l.inventory_item_id === variants[i].inventory_item_id &&
          l.location_id === id,
      );
    assert.equal(at(target.id).stocked_quantity, storeQty[i]);
    assert.equal(at(target.id).reserved_quantity, storeReserved[i]);
    assert.equal(at(source.id).stocked_quantity, warehouseQty[i]);
    assert.equal(at(source.id).reserved_quantity, 0);
  }
  return levels;
}
async function fault(kind, id) {
  const suffix = crypto.randomUUID().replaceAll("-", "");
  const fn = "return_test_" + suffix;
  let table, when, condition;
  if (kind === "effect") {
    table = "consignment_stock_effect";
    when = "UPDATE";
    condition = `NEW.applied AND NEW.effect_key LIKE 'consignment:return:${id}:%'`;
  } else if (kind === "correlation") {
    table = (
      await db.query(
        "SELECT table_name FROM information_schema.columns WHERE column_name='consignment_return_id' AND table_schema='public' AND table_name LIKE '%fulfillment%'",
      )
    ).rows[0].table_name;
    when = "INSERT";
    condition = `NEW.consignment_return_id='${id}'`;
  } else {
    table = "consignment_logistics_operation";
    when = "INSERT";
    condition = `NEW.return_id='${id}'`;
  }
  await db.query(
    `CREATE FUNCTION ${fn}() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF ${condition} THEN RAISE EXCEPTION 'Owned Return persistence failure'; END IF; RETURN NEW; END $$; CREATE TRIGGER ${fn} BEFORE ${when} ON "${table}" FOR EACH ROW EXECUTE FUNCTION ${fn}();`,
  );
  return async () =>
    db.query(
      `DROP TRIGGER IF EXISTS ${fn} ON "${table}"; DROP FUNCTION IF EXISTS ${fn}();`,
    );
}
try {
  for (const quantity of [0, -1, 1.5, "2", null, undefined, 2147483648]) {
    const body = t.payload([quantity]);
    assert.equal((await post("/admin/consignment/returns", body)).status, 400);
  }
  const invalid = t.payload();
  for (const extra of [
    { company_id: t.company.id },
    { actor_id: "forged" },
    { source_location_id: source.id },
    { snapshot: {} },
  ])
    assert.equal(
      (await post("/admin/consignment/returns", { ...invalid, ...extra }))
        .status,
      400,
    );
  assert.equal(
    (await post("/admin/consignment/returns", { ...invalid, lines: [] }))
      .status,
    400,
  );
  assert.equal(
    (
      await post("/admin/consignment/returns", {
        ...invalid,
        lines: [invalid.lines[0], invalid.lines[0]],
      })
    ).status,
    400,
  );
  assert.equal(
    (
      await request("/admin/consignment/returns", {
        method: "POST",
        body: invalid,
        auth: false,
      })
    ).status,
    401,
  );
  assert.equal(
    (await post("/admin/consignment/returns", t.payload([1, 11]))).status,
    400,
  );
  assert.equal(
    (
      await post("/admin/consignment/returns", {
        ...t.payload([1]),
        stock_location_id: source.id,
      })
    ).status,
    404,
  );
  const reservation = ok(
    await post("/admin/reservations", {
      inventory_item_id: variants[1].inventory_item_id,
      location_id: target.id,
      quantity: 9,
    }),
  ).reservation;
  assert.equal(
    (await post("/admin/consignment/returns", t.payload([1, 2]))).status,
    400,
  );
  ok(
    await request("/admin/reservations/" + reservation.id, {
      method: "DELETE",
    }),
  );
  await verify([10, 10], [0, 0], [100, 100]);
  check(
    "strict positive/missing/duplicate/excessive all-line quantities, reservations, authentication and forged ownership refused before effects",
  );
  const unmanaged = ok(
    await post("/admin/products", {
      title: t.prefix + "-unmanaged",
      handle: t.prefix + "-unmanaged",
      options: [{ title: "Size", values: ["One"] }],
      variants: [
        {
          title: "Unmanaged",
          sku: t.prefix + "-unmanaged",
          manage_inventory: false,
          options: { Size: "One" },
          prices: [],
        },
      ],
    }),
  ).product;
  try {
    assert.equal(
      (
        await post("/admin/consignment/returns", {
          ...t.payload([1]),
          lines: [{ variant_id: unmanaged.variants[0].id, quantity: 1 }],
        })
      ).status,
      400,
    );
  } finally {
    ok(await request("/admin/products/" + unmanaged.id, { method: "DELETE" }));
  }
  const body = t.payload(),
    race = await Promise.all(
      Array.from({ length: 4 }, () => post("/admin/consignment/returns", body)),
    );
  const r = ok(race[0], 201).return;
  t.returnOwned.push(r.id);
  for (const rr of race) assert.equal(ok(rr, 201).return.id, r.id);
  assert.equal(
    ok(
      await post("/admin/consignment/returns", {
        ...body,
        lines: body.lines.slice().reverse(),
      }),
      201,
    ).return.id,
    r.id,
  );
  assert.equal(
    (
      await post("/admin/consignment/returns", {
        ...body,
        lines: [{ ...body.lines[0], quantity: 1 }],
      })
    ).status,
    400,
  );
  for (const a of ["prepare", "ship", "receive"]) {
    assert.equal(
      (
        await request(`/admin/consignment/returns/${r.id}/${a}`, {
          method: "POST",
          body: {},
          auth: false,
        })
      ).status,
      401,
    );
    assert.equal((await action(r.id, a, { actor_id: "forged" })).status, 400);
  }
  for (const a of ["ship", "receive"])
    assert.equal((await action(r.id, a)).status, 400);
  for (const loc of [target.id, "missing"])
    assert.equal(
      (await action(r.id, "prepare", { target_location_id: loc })).status,
      400,
    );
  const extraCompany = ok(
    await post("/admin/b2b/companies", {
      name: t.prefix + "-other",
      slug: t.prefix + "-other",
      currency_code: "eur",
    }),
    201,
  ).company;
  try {
    await db.query(
      "UPDATE consignment_company_stock_location SET b2b_company_id=$1 WHERE stock_location_id=$2",
      [extraCompany.id, target.id],
    );
    for (const a of ["prepare", "ship", "receive"])
      assert.equal((await action(r.id, a)).status, 400);
  } finally {
    await db.query(
      "UPDATE consignment_company_stock_location SET b2b_company_id=$1 WHERE stock_location_id=$2",
      [t.company.id, target.id],
    );
    await db.query("DELETE FROM b2b_company WHERE id=$1", [extraCompany.id]);
  }
  const mapping = `/admin/products/${t.product.id}/variants/${variants[1].id}/inventory-items`;
  ok(
    await post(mapping, {
      inventory_item_id: variants[1].inventory_item_id,
      required_quantity: 2,
    }),
  );
  assert.equal(
    (await action(r.id, "prepare", { target_location_id: source.id })).status,
    400,
  );
  ok(
    await post(mapping, {
      inventory_item_id: variants[1].inventory_item_id,
      required_quantity: 1,
    }),
  );
  const missing = await t.create([1, 1]);
  ok(
    await post(
      `/admin/inventory-items/${variants[1].inventory_item_id}/location-levels/${source.id}`,
      { stocked_quantity: 0 },
    ),
  );
  ok(
    await request(
      `/admin/inventory-items/${variants[1].inventory_item_id}/location-levels/${source.id}`,
      { method: "DELETE" },
    ),
  );
  assert.equal(
    (await action(missing.id, "prepare", { target_location_id: source.id }))
      .status,
    400,
  );
  ok(
    await post(
      `/admin/inventory-items/${variants[1].inventory_item_id}/location-levels`,
      { location_id: source.id, stocked_quantity: 100 },
    ),
  );
  const reserved = ok(
    await post("/admin/reservations", {
      inventory_item_id: variants[1].inventory_item_id,
      location_id: target.id,
      quantity: 9,
    }),
  ).reservation;
  assert.equal(
    (await action(r.id, "prepare", { target_location_id: source.id })).status,
    400,
  );
  ok(await request("/admin/reservations/" + reserved.id, { method: "DELETE" }));
  await verify([10, 10], [0, 0], [100, 100]);
  check(
    "concurrent creation and canonical replay stable; changed payload, wrong Company, invalid roles, order, missing levels and unsupported mapping refused",
  );
  let undo = await fault("plan", r.id);
  try {
    assert.equal(
      (await action(r.id, "prepare", { target_location_id: source.id })).status,
      500,
    );
  } finally {
    await undo();
  }
  await verify([10, 10], [0, 0], [100, 100]);
  undo = await fault("correlation", r.id);
  try {
    assert.equal(
      (await action(r.id, "prepare", { target_location_id: source.id })).status,
      500,
    );
  } finally {
    await undo();
  }
  await verify([10, 10], [2, 3], [100, 100]);
  const fBefore = (
    await db.query(
      "SELECT * FROM fulfillment WHERE metadata->>'consignment_operation'=$1 AND deleted_at IS NULL",
      [key(r.id)],
    )
  ).rows;
  assert.equal(fBefore.length, 1);
  let prepared = ok(
    await action(r.id, "prepare", { target_location_id: source.id }),
  ).return;
  assert.ok(prepared.shipment.packed_at);
  assert.equal(prepared.shipment.shipped_at, null);
  assert.equal(prepared.shipment.source.name, target.name);
  assert.equal(prepared.shipment.target.name, source.name);
  for (const rr of await Promise.all(
    Array.from({ length: 4 }, () =>
      action(r.id, "prepare", { target_location_id: source.id }),
    ),
  ))
    assert.deepEqual(ok(rr).return, prepared);
  assert.equal(
    (await action(r.id, "prepare", { target_location_id: other.id })).status,
    400,
  );
  assert.equal((await action(r.id, "receive")).status, 400);
  const native = (
    await db.query("SELECT * FROM shipping_option WHERE id=$1", [
      fBefore[0].shipping_option_id,
    ])
  ).rows[0];
  assert.equal(native.data.is_return, true);
  assert.equal(native.data.id, "manual-fulfillment-return");
  const secondReservation = (
    await db.query(
      "SELECT * FROM reservation_item WHERE external_id=$1 AND deleted_at IS NULL",
      [key(r.id) + ":reserve:" + variants[1].inventory_item_id],
    )
  ).rows[0];
  assert.ok(secondReservation);
  ok(
    await post("/admin/reservations/" + secondReservation.id, { quantity: 1 }),
  );
  assert.equal((await action(r.id, "ship")).status, 400);
  await verify([10, 10], [2, 1], [100, 100]);
  assert.equal(
    (
      await db.query(
        "SELECT count(*) FROM consignment_stock_effect WHERE effect_key LIKE $1",
        [key(r.id) + ":ship:%"],
      )
    ).rows[0].count,
    "0",
  );
  ok(
    await post("/admin/reservations/" + secondReservation.id, { quantity: 3 }),
  );
  check(
    "real return provider Fulfillment/return-only native option, packed date/link and exact reservations; actual pre-plan and post-Fulfillment link persistence failures recovered once",
  );
  undo = await fault("effect", r.id);
  try {
    assert.equal((await action(r.id, "ship")).status, 500);
  } finally {
    await undo();
  }
  const effects = (
    await db.query(
      "SELECT * FROM consignment_stock_effect WHERE effect_key LIKE $1",
      [key(r.id) + ":ship:%"],
    )
  ).rows;
  assert.equal(effects.length, 1);
  assert.equal(effects[0].applied, false);
  const receipt = (
    await db.query(
      "SELECT metadata FROM inventory_level WHERE inventory_item_id=$1 AND location_id=$2 AND deleted_at IS NULL",
      [effects[0].evidence.item, target.id],
    )
  ).rows[0];
  assert.equal(
    receipt.metadata.consignment_effects[effects[0].effect_key],
    effects[0].id,
  );
  let shipped = ok(await action(r.id, "ship")).return;
  assert.ok(shipped.shipment.shipped_at);
  await verify([8, 7], [0, 0], [100, 100]);
  for (const rr of await Promise.all(
    Array.from({ length: 4 }, () => action(r.id, "ship")),
  ))
    assert.deepEqual(ok(rr).return, shipped);
  check(
    "actual native debit committed before effect-save exception; retry uses durable receipt, completes remaining line and releases reservations once; concurrent ship replay",
  );
  for (const extra of [
    { quantity: 1 },
    { lines: body.lines },
    { target_location_id: other.id },
  ])
    assert.equal((await action(r.id, "receive", extra)).status, 400);
  undo = await fault("effect", r.id);
  try {
    assert.equal((await action(r.id, "receive")).status, 500);
  } finally {
    await undo();
  }
  let received = ok(await action(r.id, "receive")).return;
  assert.ok(received.shipment.delivered_at);
  assert.equal(received.shipment.packed_at, prepared.shipment.packed_at);
  assert.equal(received.shipment.shipped_at, shipped.shipment.shipped_at);
  await verify([8, 7], [0, 0], [102, 103]);
  for (const rr of await Promise.all(
    Array.from({ length: 4 }, () => action(r.id, "receive")),
  ))
    assert.deepEqual(ok(rr).return, received);
  assert.equal(
    (
      await db.query(
        "SELECT count(*) FROM fulfillment WHERE metadata->>'consignment_operation'=$1 AND deleted_at IS NULL",
        [key(r.id)],
      )
    ).rows[0].count,
    "1",
  );
  const mixed = ok(
    await request(`/admin/consignment/stores/${target.id}/operations`),
  ).operations;
  assert.ok(
    mixed.some(
      (x) => x.id === r.id && x.type === "return" && x.status === "received",
    ),
  );
  check(
    "actual receipt credit/save failure recovers all lines once, original native dates persist; complete-only receipt, concurrent receive, unified Operations Query",
  );
  const empty = await t.create([8, 7]);
  ok(await action(empty.id, "prepare", { target_location_id: source.id }));
  undo = await fault("effect", empty.id);
  try {
    assert.equal((await action(empty.id, "ship")).status, 500);
  } finally {
    await undo();
  }
  ok(await action(empty.id, "ship"));
  await verify([0, 0], [0, 0], [102, 103]);
  ok(await action(empty.id, "ship"));
  await verify([0, 0], [0, 0], [102, 103]);
  // A processed creation replay resolves before the now-empty store availability check.
  const persisted = (
    await db.query("SELECT operation_key FROM consignment_return WHERE id=$1", [
      empty.id,
    ])
  ).rows[0];
  assert.equal(
    ok(
      await post(
        "/admin/consignment/returns",
        t.payload([8, 7], persisted.operation_key),
      ),
      201,
    ).return.id,
    empty.id,
  );
  ok(await action(empty.id, "receive"));
  ok(await action(empty.id, "receive"));
  await verify([0, 0], [0, 0], [110, 110]);
  assert.equal(
    (await post("/admin/consignment/returns", t.payload([1]))).status,
    400,
  );
  const consumer = spawnSync(
    "node",
    [
      path.join(
        root,
        "artifacts/consignment-consumer/node_modules/@medusajs/cli/cli.js",
      ),
      "exec",
      "./src/scripts/verify-consignment-returns.js",
    ],
    {
      cwd: path.join(root, "artifacts/consignment-consumer"),
      env: {
        ...process.env,
        CONSIGNMENT_VERIFY_RETURN: empty.id,
        NODE_ENV: "development",
        MEDUSA_DISABLE_TELEMETRY: "true",
      },
      encoding: "utf8",
    },
  );
  await writeFile(
    path.join(episode, "preuves/increment-06/packed-consumer.log"),
    consumer.stdout + consumer.stderr,
  );
  assert.equal(consumer.status, 0, consumer.stdout + consumer.stderr);
  check(
    "unmanaged variants refused; real native debit to zero with trace-save failure recovers without a second debit; processed creation/ship/receipt replay at zero stock",
  );
  assert.deepEqual(await snapshot(), baseline);
  assert.deepEqual(await nativeHistory(), history);
  check(
    "original Atlas stock/reservations, Request/Sales histories and Order/return/refund/payment rows unchanged",
  );
  await writeFile(
    path.join(
      episode,
      `preuves/increment-06/${process.env.CONSIGNMENT_RETURN_PROOF || "returns-http"}.json`,
    ),
    JSON.stringify(
      {
        at: new Date().toISOString(),
        checks,
        passed: checks.length,
        real_process_crash: false,
        recovery:
          "Scoped PostgreSQL exceptions on own Consignment plan/link/effect persistence after real native commits; no native DML/failpoint API or HTTP mock.",
      },
      null,
      2,
    ),
  );
} finally {
  await t.cleanup();
}
