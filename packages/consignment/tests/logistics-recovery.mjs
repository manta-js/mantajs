import assert from "node:assert/strict";
import { writeFile, readFile, unlink } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { logisticsFixture } from "../../../tests/consignment/logistics-fixtures.mjs";
import { episode, root } from "../../../tests/consignment/environment.mjs";
const t = await logisticsFixture("logistics-recovery");
const { db, ok, action, source, variants, request, target } = t;
const checks = [];
const check = (x) => {
  checks.push(x);
  console.log("PASS", x);
};
async function reconstruct(input) {
  await writeFile(
    path.join(episode, ".private/logistics-test-input.json"),
    JSON.stringify(input),
    { mode: 0o600 },
  );
  const p = spawnSync(
    "node",
    [
      path.join(
        root,
        "artifacts/consignment-consumer/node_modules/@medusajs/cli/cli.js",
      ),
      "exec",
      "./src/scripts/logistics-recovery.js",
    ],
    {
      cwd: path.join(root, "artifacts/consignment-consumer"),
      env: {
        ...process.env,
        NODE_ENV: "development",
        MEDUSA_DISABLE_TELEMETRY: "true",
      },
      encoding: "utf8",
    },
  );
  assert.equal(p.status, 0, p.stdout + p.stderr);
  return JSON.parse(
    await readFile(path.join(episode, ".private/logistics-test-output.json")),
  );
}
async function blockApplied() {
  await db.query(
    `CREATE FUNCTION consignment_test_effect_fail() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.applied THEN RAISE EXCEPTION 'Owned recovery test trace-save failure'; END IF; RETURN NEW; END $$; CREATE TRIGGER consignment_test_effect_fail BEFORE UPDATE ON consignment_stock_effect FOR EACH ROW EXECUTE FUNCTION consignment_test_effect_fail();`,
  );
}
async function unblock() {
  await db.query(
    "DROP TRIGGER IF EXISTS consignment_test_effect_fail ON consignment_stock_effect; DROP FUNCTION IF EXISTS consignment_test_effect_fail();",
  );
}
const key = (id) => `consignment:deposit:${id}`;
try {
  const template = await t.create();
  let p = ok(
    await action(template.id, "prepare", { source_location_id: source.id }),
  ).request;
  const packed = p.shipment.packed_at;
  const reconstructed = await reconstruct({
    mode: "unlink",
    request_id: template.id,
  });
  assert.equal(
    (await request(`/admin/consignment/requests/${template.id}`)).data.request
      .shipment,
    null,
  );
  p = ok(
    await action(template.id, "prepare", { source_location_id: source.id }),
  ).request;
  assert.equal(p.shipment.packed_at, packed);
  assert.equal(
    (
      await db.query(
        "SELECT count(*) FROM fulfillment WHERE metadata->>'consignment_operation'=$1 AND deleted_at IS NULL",
        [key(template.id)],
      )
    ).rows[0].count,
    "1",
  );
  assert.ok(reconstructed.fulfillment_id);
  check(
    "reconstructed crash window after native creation before link save: same correlated Fulfillment and original packed date recovered",
  );
  const partial = await t.create();
  await reconstruct({
    mode: "partial-reservation",
    request_id: partial.id,
    template_id: template.id,
  });
  assert.equal((await action(partial.id, "cancel")).status, 400);
  assert.equal((await action(partial.id, "ship")).status, 400);
  ok(await action(partial.id, "prepare", { source_location_id: source.id }));
  const res = (
    await db.query(
      "SELECT * FROM reservation_item WHERE external_id LIKE $1 AND deleted_at IS NULL",
      [key(partial.id) + ":reserve:%"],
    )
  ).rows;
  assert.equal(res.length, 2);
  assert.deepEqual(
    res.map((r) => Number(r.quantity)).sort((a, b) => a - b),
    [3, 15],
  );
  check(
    "reconstructed partial multi-line preparation resumes existing reservation, reserves remaining line once and forbids cancellation",
  );
  await blockApplied();
  const failedShip = await action(template.id, "ship");
  assert.equal(failedShip.status, 500);
  await unblock();
  let effects = (
    await db.query(
      "SELECT * FROM consignment_stock_effect WHERE effect_key LIKE $1",
      [key(template.id) + ":ship:%"],
    )
  ).rows;
  assert.equal(effects.length, 1);
  assert.equal(effects[0].applied, false);
  const [changed] = (
    await db.query(
      "SELECT * FROM inventory_level WHERE inventory_item_id=$1 AND location_id=$2 AND deleted_at IS NULL",
      [variants[0].inventory_item_id, source.id],
    )
  ).rows;
  assert.equal(Number(changed.stocked_quantity), 85);
  assert.ok(changed.metadata.consignment_effects[effects[0].effect_key]);
  assert.equal(
    (await request(`/admin/consignment/requests/${template.id}`)).data.request
      .shipment.shipped_at,
    null,
  );
  p = ok(await action(template.id, "ship")).request;
  assert.ok(p.shipment.shipped_at);
  let sourceLevels = (await t.levels()).filter(
    (l) => l.location_id === source.id,
  );
  assert.deepEqual(
    sourceLevels.map((l) => l.stocked_quantity).sort((a, b) => a - b),
    [85, 97],
  );
  assert.deepEqual(
    sourceLevels.map((l) => l.reserved_quantity).sort((a, b) => a - b),
    [3, 15],
  );
  check(
    "actual trace-save failure after native decrement: persisted native receipt resumes without duplicate decrement, releases only owned reservations",
  );
  await blockApplied();
  const failedReceive = await action(template.id, "receive");
  assert.equal(failedReceive.status, 500);
  await unblock();
  const targetFirst = (
    await db.query(
      "SELECT * FROM inventory_level WHERE inventory_item_id=$1 AND location_id=$2 AND deleted_at IS NULL",
      [variants[0].inventory_item_id, target.id],
    )
  ).rows[0];
  assert.equal(Number(targetFirst.stocked_quantity), 15);
  ok(await action(template.id, "receive"));
  const targetLevels = (await t.levels()).filter(
    (l) => l.location_id === target.id,
  );
  assert.deepEqual(
    targetLevels.map((l) => l.stocked_quantity).sort((a, b) => a - b),
    [3, 15],
  );
  check(
    "actual trace-save failure after native receipt credit: retry credits remaining line and never credits first line twice",
  );
  // Fail closed when a prepared but unmarked effect has an intervening native write.
  const level = (
    await db.query(
      "SELECT * FROM inventory_level WHERE inventory_item_id=$1 AND location_id=$2 AND deleted_at IS NULL",
      [variants[0].inventory_item_id, source.id],
    )
  ).rows[0];
  const fingerprint = JSON.stringify({
    stock: Number(level.stocked_quantity),
    reserved: Number(level.reserved_quantity),
    metadata: level.metadata || null,
    updated_at: new Date(level.updated_at).toISOString(),
  });
  await db.query(
    "INSERT INTO consignment_stock_effect(id,effect_key,operation_id,evidence) VALUES($1,$2,$3,$4)",
    [
      "ceff_test_" + crypto.randomUUID(),
      key(partial.id) + ":ship:" + variants[0].inventory_item_id,
      (
        await db.query(
          "SELECT id FROM consignment_logistics_operation WHERE request_id=$1",
          [partial.id],
        )
      ).rows[0].id,
      JSON.stringify({
        item: variants[0].inventory_item_id,
        location: source.id,
        delta: -15,
        before: fingerprint,
        after: Number(level.stocked_quantity) - 15,
      }),
    ],
  );
  ok(
    await t.post(
      `/admin/inventory-items/${variants[0].inventory_item_id}/location-levels/${source.id}`,
      { stocked_quantity: 86 },
    ),
  );
  const conflict = await action(partial.id, "ship");
  assert.equal(conflict.status, 400);
  assert.match(conflict.data.message, /Inventory changed during recovery/);
  assert.equal(
    (await t.levels()).find(
      (l) =>
        l.inventory_item_id === variants[0].inventory_item_id &&
        l.location_id === source.id,
    ).stocked_quantity,
    86,
  );
  check(
    "reconstructed pending effect + unrelated native adjustment fails closed and preserves unrelated stock change",
  );
  const missing = await t.create();
  ok(await action(missing.id, "prepare", { source_location_id: source.id }));
  const untouched = (
    await db.query(
      "SELECT * FROM inventory_level WHERE inventory_item_id=$1 AND location_id=$2 AND deleted_at IS NULL",
      [variants[0].inventory_item_id, source.id],
    )
  ).rows[0];
  const missingFingerprint = JSON.stringify({
    stock: Number(untouched.stocked_quantity),
    reserved: Number(untouched.reserved_quantity),
    metadata: untouched.metadata || null,
    updated_at: new Date(untouched.updated_at).toISOString(),
  });
  await db.query(
    "INSERT INTO consignment_stock_effect(id,effect_key,operation_id,evidence) VALUES($1,$2,$3,$4)",
    [
      "ceff_test_" + crypto.randomUUID(),
      key(missing.id) + ":ship:" + variants[0].inventory_item_id,
      (
        await db.query(
          "SELECT id FROM consignment_logistics_operation WHERE request_id=$1",
          [missing.id],
        )
      ).rows[0].id,
      JSON.stringify({
        item: variants[0].inventory_item_id,
        location: source.id,
        delta: -15,
        before: missingFingerprint,
        after: Number(untouched.stocked_quantity) - 15,
      }),
    ],
  );
  ok(await action(missing.id, "ship"));
  assert.equal(
    (await t.levels()).find(
      (l) =>
        l.inventory_item_id === variants[0].inventory_item_id &&
        l.location_id === source.id,
    ).stocked_quantity,
    71,
  );
  ok(await action(missing.id, "ship"));
  assert.equal(
    (await t.levels()).find(
      (l) =>
        l.inventory_item_id === variants[0].inventory_item_id &&
        l.location_id === source.id,
    ).stocked_quantity,
    71,
  );
  check(
    "reconstructed intent saved before missing native effect, unchanged fingerprint: retry applies once and replay remains stable",
  );
  await reconstruct({ mode: "native-date", request_id: partial.id });
  assert.equal((await action(partial.id, "receive")).status, 400);
  check(
    "native Admin date changed outside orchestration is refused when matching stock effects are absent",
  );
  await writeFile(
    path.join(
      episode,
      `preuves/${process.env.CONSIGNMENT_PROOF_INCREMENT || "increment-06"}/recovery.json`,
    ),
    JSON.stringify(
      {
        at: new Date().toISOString(),
        checks,
        passed: checks.length,
        real_process_crash: false,
        method:
          "Owned persisted-state reconstruction; actual Consignment trace-save exceptions after native quantity+metadata commits. No production flags or HTTP mocks.",
      },
      null,
      2,
    ),
  );
} finally {
  await unblock();
  await t.cleanup();
  for (const f of ["logistics-test-input.json", "logistics-test-output.json"])
    await unlink(path.join(episode, ".private", f)).catch(() => {});
}
