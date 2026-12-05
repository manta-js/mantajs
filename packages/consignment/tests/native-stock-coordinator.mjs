import assert from "node:assert/strict";
import { writeFile, readFile, unlink } from "node:fs/promises";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";
import { logisticsFixture } from "../../../tests/consignment/logistics-fixtures.mjs";
import {
  episode,
  root,
  database,
  base,
  credentials,
} from "../../../tests/consignment/environment.mjs";
const red = process.argv.includes("--red"),
  t = await logisticsFixture("coordinator"),
  barrier = await database(),
  checks = [];
const { db, ok, source, variants, action, post } = t;
const item = variants[0].inventory_item_id;
try {
  for (const mode of red
    ? ["direct"]
    : ["direct", "item-batch", "global-batch"]) {
    const r = await t.create([15]);
    ok(await action(r.id, "prepare", { source_location_id: source.id }));
    await barrier.query("BEGIN");
    await barrier.query("LOCK TABLE consignment_stock_effect IN SHARE MODE");
    const shipping = action(r.id, "ship");
    let paused = false;
    for (let n = 0; n < 100; n++) {
      const rows = (
        await db.query(
          "SELECT pid FROM pg_stat_activity WHERE wait_event_type='Lock' AND query ILIKE '%insert into%consignment_stock_effect%'",
        )
      ).rows;
      if (rows.length) {
        paused = true;
        break;
      }
      await delay(25);
    }
    assert.ok(
      paused,
      "Consignment must be paused after reading stock, before saving its effect intent",
    );
    const route =
      mode === "direct"
        ? `/admin/inventory-items/${item}/location-levels/${source.id}`
        : mode === "item-batch"
          ? `/admin/inventory-items/${item}/location-levels/batch`
          : "/admin/inventory-items/location-levels/batch";
    const body =
      mode === "direct"
        ? { stocked_quantity: 120 }
        : {
            update: [
              {
                inventory_item_id: item,
                location_id: source.id,
                stocked_quantity: 120,
              },
            ],
          };
    if (mode === "item-batch") delete body.update[0].inventory_item_id;
    let settled = false;
    const editing = post(route, body).then((r) => {
      settled = true;
      return r;
    });
    await delay(red ? 500 : 250);
    const completedWhilePaused = settled;
    if (red)
      assert.equal(
        completedWhilePaused,
        true,
        "Before fix, real native Admin edit bypasses the held Consignment item lock",
      );
    else
      assert.equal(
        completedWhilePaused,
        false,
        "Native Admin edit must wait for the Consignment item lock",
      );
    await barrier.query("COMMIT");
    ok(await shipping);
    ok(await editing);
    const level = (
      await db.query(
        "SELECT stocked_quantity FROM inventory_level WHERE inventory_item_id=$1 AND location_id=$2 AND deleted_at IS NULL",
        [item, source.id],
      )
    ).rows[0];
    assert.equal(Number(level.stocked_quantity), red ? 85 : 120);
    checks.push({
      mode,
      actual_http_interleaving: true,
      barrier:
        "Consignment-only table lock pauses effect-intent INSERT after native stock read",
      admin_completed_while_consignment_paused: completedWhilePaused,
      final_stock: Number(level.stocked_quantity),
      lost_native_edit: red,
    });
    console.log(
      "PASS",
      red
        ? "observed pre-fix lost native Admin edit"
        : mode + " native Admin edit serialized with Consignment movement",
    );
    ok(
      await post(
        `/admin/inventory-items/${item}/location-levels/${source.id}`,
        { stocked_quantity: 100 },
      ),
    );
  }
  if (!red) {
    const deletionRequest = await t.create([1, 3]);
    ok(
      await action(deletionRequest.id, "prepare", {
        source_location_id: source.id,
      }),
    );
    const deleteLevel = (
      await db.query(
        "SELECT id FROM inventory_level WHERE inventory_item_id=$1 AND location_id=$2 AND deleted_at IS NULL",
        [variants[1].inventory_item_id, t.other.id],
      )
    ).rows[0].id;
    await barrier.query("BEGIN");
    await barrier.query("LOCK TABLE consignment_stock_effect IN SHARE MODE");
    const deletionShip = action(deletionRequest.id, "ship");
    let deletionPaused = false;
    for (let i = 0; i < 100; i++) {
      if (
        (
          await db.query(
            "SELECT pid FROM pg_stat_activity WHERE wait_event_type='Lock' AND query ILIKE '%insert into%consignment_stock_effect%'",
          )
        ).rows.length
      ) {
        deletionPaused = true;
        break;
      }
      await delay(25);
    }
    assert.ok(deletionPaused);
    let deleted = false;
    const deletion = post("/admin/inventory-items/location-levels/batch", {
      delete: [deleteLevel],
    }).then((r) => {
      deleted = true;
      return r;
    });
    await delay(200);
    assert.equal(deleted, false);
    await barrier.query("COMMIT");
    ok(await deletionShip);
    ok(await deletion);
    assert.equal(
      (
        await db.query(
          "SELECT id FROM inventory_level WHERE id=$1 AND deleted_at IS NULL",
          [deleteLevel],
        )
      ).rows.length,
      0,
    );
    ok(
      await post(
        `/admin/inventory-items/${item}/location-levels/${source.id}`,
        { stocked_quantity: 100 },
      ),
    );
    checks.push({
      global_batch_delete_resolves_native_level_id_to_actual_item_lock: true,
    });
    console.log(
      "PASS native batch deletion locks the actual item resolved from its level ID",
    );
    const failedNative = await post(
      `/admin/inventory-items/${item}/location-levels/absent-owned-location`,
      { stocked_quantity: 1 },
    );
    assert.ok(
      [400, 404].includes(failedNative.status),
      JSON.stringify(failedNative),
    );
    ok(
      await post(
        `/admin/inventory-items/${item}/location-levels/${source.id}`,
        { stocked_quantity: 100 },
      ),
    );
    const closed = await t.create([15]);
    ok(await action(closed.id, "prepare", { source_location_id: source.id }));
    await barrier.query("BEGIN");
    await barrier.query("LOCK TABLE consignment_stock_effect IN SHARE MODE");
    const closingShip = action(closed.id, "ship");
    let waiting = false;
    for (let i = 0; i < 100; i++) {
      if (
        (
          await db.query(
            "SELECT pid FROM pg_stat_activity WHERE wait_event_type='Lock' AND query ILIKE '%insert into%consignment_stock_effect%'",
          )
        ).rows.length
      ) {
        waiting = true;
        break;
      }
      await delay(25);
    }
    assert.ok(waiting);
    const login = await fetch(base + "/auth/user/emailpass", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        email: credentials.email,
        password: credentials.password,
      }),
    });
    assert.equal(login.status, 200);
    const { token } = await login.json();
    const controller = new AbortController();
    let closedResult = false;
    const closingEdit = fetch(
      base + `/admin/inventory-items/${item}/location-levels/${source.id}`,
      {
        method: "POST",
        signal: controller.signal,
        headers: {
          authorization: `Bearer ${token}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({ stocked_quantity: 120 }),
      },
    ).then(
      () => {
        closedResult = true;
      },
      (e) => {
        assert.equal(e.name, "AbortError");
      },
    );
    await delay(200);
    assert.equal(closedResult, false);
    controller.abort();
    await closingEdit;
    await delay(50);
    await barrier.query("COMMIT");
    ok(await closingShip);
    await delay(100);
    assert.equal(
      (await t.levels()).find(
        (l) => l.inventory_item_id === item && l.location_id === source.id,
      ).stocked_quantity,
      85,
    );
    ok(
      await post(
        `/admin/inventory-items/${item}/location-levels/${source.id}`,
        { stocked_quantity: 100 },
      ),
    );
    checks.push({
      actual_http_disconnect_while_queued: true,
      closed_edit_not_dispatched: true,
      item_lock_reusable: true,
    });
    console.log(
      "PASS actual disconnected native Admin edit does not run later; native failure and close release locks",
    );
    const invalid = await post(
      `/admin/inventory-items/${item}/location-levels/${source.id}`,
      { stocked_quantity: -1 },
    );
    assert.equal(invalid.status, 400);
    assert.ok(invalid.data.message);
    ok(
      await post(
        `/admin/inventory-items/${item}/location-levels/${source.id}`,
        { stocked_quantity: 100 },
      ),
    );
    assert.equal(
      (
        await t.request(
          `/admin/inventory-items/${item}/location-levels/${source.id}`,
          { method: "POST", body: { stocked_quantity: 999 }, auth: false },
        )
      ).status,
      401,
    );
    checks.push({
      native_validation_auth_preserved: true,
      failed_native_response_releases_lock: true,
    });
    await writeFile(
      path.join(episode, ".private/coordinator-order-input.json"),
      JSON.stringify({
        source_id: source.id,
        variant_id: variants[0].id,
        item_id: item,
      }),
      { mode: 0o600 },
    );
    const fixtureRun = spawnSync(
      "node",
      [
        path.join(
          root,
          "artifacts/consignment-consumer/node_modules/@medusajs/cli/cli.js",
        ),
        "exec",
        "./src/scripts/coordinator-order-fixture.js",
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
    assert.equal(fixtureRun.status, 0, fixtureRun.stdout + fixtureRun.stderr);
    const native = JSON.parse(
      await readFile(
        path.join(episode, ".private/coordinator-order-output.json"),
      ),
    );
    const r = await t.create([15]);
    ok(await action(r.id, "prepare", { source_location_id: source.id }));
    await barrier.query("BEGIN");
    await barrier.query("LOCK TABLE consignment_stock_effect IN SHARE MODE");
    const shipping = action(r.id, "ship");
    let paused = false;
    for (let i = 0; i < 100; i++) {
      if (
        (
          await db.query(
            "SELECT pid FROM pg_stat_activity WHERE wait_event_type='Lock' AND query ILIKE '%insert into%consignment_stock_effect%'",
          )
        ).rows.length
      ) {
        paused = true;
        break;
      }
      await delay(25);
    }
    assert.ok(paused);
    let orderDone = false;
    const fulfillment = post(`/admin/orders/${native.order_id}/fulfillments`, {
      items: [{ id: native.line_id, quantity: 5 }],
      location_id: source.id,
      shipping_option_id: native.option_id,
      no_notification: true,
    }).then((r) => {
      orderDone = true;
      return r;
    });
    await delay(250);
    assert.equal(orderDone, false);
    await barrier.query("COMMIT");
    ok(await shipping);
    const fulfilled = ok(await fulfillment).order;
    assert.equal(
      (await t.levels()).find(
        (l) => l.inventory_item_id === item && l.location_id === source.id,
      ).stocked_quantity,
      80,
    );
    assert.equal(
      (await t.levels()).find(
        (l) => l.inventory_item_id === item && l.location_id === source.id,
      ).reserved_quantity,
      0,
    );
    const fulfillmentId = ok(
      await t.request(`/admin/orders/${native.order_id}?fields=*fulfillments`),
    ).order.fulfillments[0].id;
    ok(
      await post(
        `/admin/orders/${native.order_id}/fulfillments/${fulfillmentId}/cancel`,
        { no_notification: true },
      ),
    );
    assert.equal(
      (await t.levels()).find(
        (l) => l.inventory_item_id === item && l.location_id === source.id,
      ).stocked_quantity,
      85,
    );
    assert.equal(
      (await t.levels()).find(
        (l) => l.inventory_item_id === item && l.location_id === source.id,
      ).reserved_quantity,
      5,
    );
    checks.push({
      native_order_fulfillment_http_waited: true,
      native_order_item_lock_reused_without_deadlock: true,
      source_after_consignment_and_order: 80,
      native_cancel_stock: 85,
      native_cancel_reservation: 5,
      consignment_did_not_create_order: true,
    });
    console.log(
      "PASS actual native Order fulfillment HTTP waits, subtracts exactly5; native cancellation restores5 without double-lock deadlock",
    );
  }
  await writeFile(
    path.join(
      episode,
      `preuves/${process.env.CONSIGNMENT_PROOF_INCREMENT || "increment-06"}`,
      red ? "coordinator-red.json" : "coordinator-http.json",
    ),
    JSON.stringify(
      { at: new Date().toISOString(), red, checks, process_crash: false },
      null,
      2,
    ),
    red ? { flag: "wx" } : {},
  );
} finally {
  await barrier.query("ROLLBACK");
  await barrier.end();
  if (!red) {
    await writeFile(
      path.join(episode, ".private/coordinator-order-input.json"),
      JSON.stringify({ mode: "cleanup" }),
      { mode: 0o600 },
    );
    const clean = spawnSync(
      "node",
      [
        path.join(
          root,
          "artifacts/consignment-consumer/node_modules/@medusajs/cli/cli.js",
        ),
        "exec",
        "./src/scripts/coordinator-order-fixture.js",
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
    assert.equal(clean.status, 0, clean.stdout + clean.stderr);
  }
  await t.cleanup();
  for (const file of [
    "coordinator-order-input.json",
    "coordinator-order-output.json",
  ])
    await unlink(path.join(episode, ".private", file)).catch(() => {});
}
