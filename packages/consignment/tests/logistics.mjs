import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import { fixture, episode } from "../../../tests/consignment/environment.mjs";
import { logisticsFixture } from "../../../tests/consignment/logistics-fixtures.mjs";
const t = await logisticsFixture();
const checks = [];
const check = (x) => {
  checks.push(x);
  console.log("PASS", x);
};
const { db, ok, action, source, target, variants, other } = t;
const snapshot = async () =>
  (
    await db.query(
      "SELECT * FROM inventory_level WHERE inventory_item_id<>ALL($1) ORDER BY id",
      [variants.map((v) => v.inventory_item_id)],
    )
  ).rows;
const baseline = await snapshot();
const ordersBefore = (await db.query('SELECT * FROM "order" ORDER BY id')).rows;
async function verify(quantities, reserved, targetQ) {
  const levels = await t.levels();
  for (let i = 0; i < 2; i++) {
    const at = (loc) =>
      levels.find(
        (l) =>
          l.inventory_item_id === variants[i].inventory_item_id &&
          l.location_id === loc,
      );
    assert.equal(at(source.id).stocked_quantity, quantities[i]);
    assert.equal(at(source.id).reserved_quantity, reserved[i]);
    assert.equal(at(target.id).stocked_quantity, targetQ[i]);
    assert.equal(at(target.id).reserved_quantity, 0);
  }
  return levels;
}
try {
  const warehouses = ok(await t.request("/admin/consignment/warehouses"));
  assert.equal(
    warehouses.default_source_id,
    fixture.locations["Warehouse North"].id,
  );
  assert.ok(
    !warehouses.warehouses.some((w) =>
      [
        fixture.locations["Atlas Centre"].id,
        fixture.locations["Atlas Nord"].id,
        target.id,
      ].includes(w.id),
    ),
  );
  const r = await t.create();
  for (const name of ["prepare", "ship", "receive"])
    assert.equal(
      (
        await t.request(`/admin/consignment/requests/${r.id}/${name}`, {
          method: "POST",
          body: {},
          auth: false,
        })
      ).status,
      401,
    );
  assert.equal(
    (
      await action(r.id, "prepare", {
        source_location_id: fixture.locations["Atlas Nord"].id,
      })
    ).status,
    400,
  );
  const beforeFailures = await t.levels();
  const extraCompany = ok(
    await t.post("/admin/b2b/companies", {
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
    assert.equal(
      (await action(r.id, "prepare", { source_location_id: source.id })).status,
      400,
    );
  } finally {
    await db.query(
      "UPDATE consignment_company_stock_location SET b2b_company_id=$1 WHERE stock_location_id=$2",
      [t.company.id, target.id],
    );
    await db.query("DELETE FROM b2b_company WHERE id=$1", [extraCompany.id]);
  }
  const nativeVariant = `/admin/products/${t.product.id}/variants/${variants[0].id}`;
  const unmanaged = ok(
    await t.post("/admin/products", {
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
  const unmanagedRequest = ok(
    await t.post("/admin/consignment/requests", {
      stock_location_id: target.id,
      operation_key: crypto.randomUUID(),
      lines: [{ variant_id: unmanaged.variants[0].id, quantity: 1 }],
    }),
    201,
  ).request;
  t.owned.push(unmanagedRequest.id);
  ok(await action(unmanagedRequest.id, "submit"));
  ok(await action(unmanagedRequest.id, "approve"));
  assert.equal(
    (
      await action(unmanagedRequest.id, "prepare", {
        source_location_id: source.id,
      })
    ).status,
    400,
  );
  ok(await t.request("/admin/products/" + unmanaged.id, { method: "DELETE" }));
  const inventoryLink = nativeVariant + "/inventory-items";
  ok(
    await t.post(inventoryLink, {
      inventory_item_id: variants[0].inventory_item_id,
      required_quantity: 2,
    }),
  );
  assert.equal(
    (await action(r.id, "prepare", { source_location_id: source.id })).status,
    400,
  );
  ok(
    await t.post(inventoryLink, {
      inventory_item_id: variants[0].inventory_item_id,
      required_quantity: 1,
    }),
  );
  const externalReservation = ok(
    await t.post("/admin/reservations", {
      inventory_item_id: variants[0].inventory_item_id,
      location_id: source.id,
      quantity: 90,
      description: "Owned availability proof",
    }),
  ).reservation;
  assert.equal(
    (await action(r.id, "prepare", { source_location_id: source.id })).status,
    400,
  );
  ok(
    await t.request("/admin/reservations/" + externalReservation.id, {
      method: "DELETE",
    }),
  );
  assert.deepEqual(await t.levels(), beforeFailures);
  check(
    "merchant authentication, other consignment source, wrong current partner, unmanaged/bundle mapping and existing reservations all refused safely",
  );
  const frozen = JSON.stringify(r.approval);
  for (const a of ["ship", "receive"])
    assert.equal((await action(r.id, a)).status, 400);
  assert.equal(
    (await action(r.id, "prepare", { source_location_id: target.id })).status,
    400,
  );
  assert.equal(
    (await action(r.id, "prepare", { source_location_id: "missing" })).status,
    400,
  );
  assert.equal(
    (await action(r.id, "prepare", { actor_id: "forged" })).status,
    400,
  );
  const before = await verify([100, 100], [0, 0], [0, 0]);
  const insufficient = await t.create([1, 101]);
  assert.equal(
    (
      await action(insufficient.id, "prepare", {
        source_location_id: source.id,
      })
    ).status,
    400,
  );
  assert.deepEqual(await t.levels(), before);
  const draft = await t.create([1], false);
  assert.equal(
    (await action(draft.id, "prepare", { source_location_id: source.id }))
      .status,
    400,
  );
  check(
    "all-line preflight, invalid source, forged actor, insufficient stock, draft and out-of-order refused without inventory effects",
  );
  let p = ok(
    await action(r.id, "prepare", { source_location_id: source.id }),
  ).request;
  assert.ok(p.shipment.packed_at);
  assert.equal(p.shipment.shipped_at, null);
  assert.equal(p.shipment.delivered_at, null);
  assert.equal(p.shipment.source.name, source.name);
  assert.equal(p.logistics_started, true);
  await verify([100, 100], [15, 3], [0, 0]);
  const packed = p.shipment.packed_at;
  const race = await Promise.all(
    Array.from({ length: 5 }, () =>
      action(r.id, "prepare", { source_location_id: source.id }),
    ),
  );
  for (const rr of race)
    assert.equal(ok(rr).request.shipment.packed_at, packed);
  assert.equal(
    (await action(r.id, "prepare", { source_location_id: other.id })).status,
    400,
  );
  assert.equal((await action(r.id, "cancel")).status, 400);
  assert.equal((await action(r.id, "receive")).status, 400);
  await verify([100, 100], [15, 3], [0, 0]);
  check(
    "real packed native Fulfillment, frozen multi-line mapping, native reservations, parallel prepare replay, immutable source and cancellation refusal",
  );
  p = ok(await action(r.id, "ship")).request;
  assert.ok(p.shipment.shipped_at);
  assert.equal(p.shipment.packed_at, packed);
  await verify([85, 97], [0, 0], [0, 0]);
  const shipped = p.shipment.shipped_at;
  for (const rr of await Promise.all(
    Array.from({ length: 5 }, () => action(r.id, "ship")),
  ))
    assert.equal(ok(rr).request.shipment.shipped_at, shipped);
  await verify([85, 97], [0, 0], [0, 0]);
  check(
    "native shipped date and exact warehouse decrement/reservation release, concurrent replay",
  );
  assert.equal((await action(r.id, "receive", { quantity: 1 })).status, 400);
  p = ok(await action(r.id, "receive")).request;
  assert.ok(p.shipment.delivered_at);
  assert.equal(p.shipment.shipped_at, shipped);
  await verify([85, 97], [0, 0], [15, 3]);
  const delivered = p.shipment.delivered_at;
  for (const rr of await Promise.all(
    Array.from({ length: 5 }, () => action(r.id, "receive")),
  ))
    assert.equal(ok(rr).request.shipment.delivered_at, delivered);
  assert.equal(JSON.stringify(p.approval), frozen);
  await verify([85, 97], [0, 0], [15, 3]);
  assert.equal((await action(r.id, "cancel")).status, 400);
  check(
    "complete-only receipt, native delivered date, concurrent single credit, stable original dates and frozen approval",
  );
  const competing = await Promise.all([t.create([80]), t.create([80])]);
  const competition = await Promise.all(
    competing.map((c) =>
      action(c.id, "prepare", { source_location_id: source.id }),
    ),
  );
  assert.deepEqual(competition.map((x) => x.status).sort(), [200, 400]);
  assert.equal(
    (await t.levels()).find(
      (l) =>
        l.inventory_item_id === variants[0].inventory_item_id &&
        l.location_id === source.id,
    ).reserved_quantity,
    80,
  );
  assert.ok(
    (await t.levels()).every(
      (l) =>
        l.stocked_quantity >= 0 && l.stocked_quantity >= l.reserved_quantity,
    ),
  );
  check(
    "distinct requests compete for shared native item lock: only available stock reserved, no oversell or negative quantity",
  );
  assert.deepEqual(
    (await db.query('SELECT * FROM "order" ORDER BY id')).rows,
    ordersBefore,
  );
  assert.deepEqual(await snapshot(), baseline);
  check(
    "all pre-existing native inventory rows preserved, including Atlas and warehouses",
  );
  await writeFile(
    `${episode}/preuves/${process.env.CONSIGNMENT_PROOF_INCREMENT || "increment-06"}/http-logistics.json`,
    JSON.stringify(
      { at: new Date().toISOString(), checks, passed: checks.length },
      null,
      2,
    ),
  );
} finally {
  await t.cleanup();
}
