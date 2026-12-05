import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import { countsFixture } from "../../../tests/consignment/counts-fixtures.mjs";
import { episode, fixture } from "../../../tests/consignment/environment.mjs";
const t = await countsFixture({ sales: true }),
  { db, post, request, ok, target, variants } = t;
const checks = [],
  check = (s) => {
    checks.push(s);
    console.log("PASS", s);
  };
const create = t.createCount,
  action = t.countAction;
async function level(i = 0) {
  return (
    await db.query(
      "SELECT * FROM inventory_level WHERE inventory_item_id=$1 AND location_id=$2 AND deleted_at IS NULL",
      [variants[i].inventory_item_id, target.id],
    )
  ).rows[0];
}
const qty = async (i = 0) => Number((await level(i)).stocked_quantity);
const set = async (n, i = 0) =>
  ok(
    await post(
      `/admin/inventory-items/${variants[i].inventory_item_id}/location-levels/${target.id}`,
      { stocked_quantity: n },
    ),
  );
async function protectedHistory() {
  const r = {};
  for (const tab of [
    "inventory_level",
    "consignment_request",
    "consignment_sales_report",
    "consignment_return",
    "fulfillment",
    "order",
    "refund",
    "payment_capture",
  ])
    if ((await db.query("SELECT to_regclass($1) t", [tab])).rows[0].t)
      r[tab] = (
        await db.query(
          `SELECT * FROM "${tab}" ${tab === "inventory_level" ? "WHERE inventory_item_id=$1" : ""} ORDER BY id`,
          tab === "inventory_level" ? [fixture.inventory_item_id] : [],
        )
      ).rows;
  return r;
}
const baseline = await protectedHistory();
async function fault(id, table, condition) {
  const fn = "count_test_" + crypto.randomUUID().replaceAll("-", "");
  await db.query(
    `CREATE FUNCTION ${fn}() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF ${condition} THEN RAISE EXCEPTION 'Owned Count persistence failure'; END IF; RETURN NEW; END $$; CREATE TRIGGER ${fn} BEFORE UPDATE ON ${table} FOR EACH ROW EXECUTE FUNCTION ${fn}();`,
  );
  return async () =>
    db.query(`DROP TRIGGER ${fn} ON ${table}; DROP FUNCTION ${fn}();`);
}
const immutable = (r) => ({
  lines: r.lines,
  company: r.company,
  store: r.store,
  creator: r.creator,
  counted_at: r.counted_at,
});
try {
  for (const n of [-1, 1.5, "0", null, 2147483648])
    assert.equal(
      (await post("/admin/consignment/counts", t.payload([n]))).status,
      400,
    );
  for (const extra of [
    { expected: 99 },
    { variance: 0 },
    { actor_id: "forged" },
    { creator_id: "forged" },
    { company_id: t.company.id },
    { counted_at: "2020-01-01" },
    { status: "resolved" },
    { snapshot: {} },
  ])
    assert.equal(
      (await post("/admin/consignment/counts", { ...t.payload(), ...extra }))
        .status,
      400,
    );
  assert.equal(
    (
      await post("/admin/consignment/counts", {
        ...t.payload(),
        lines: [{ variant_id: variants[0].id, counted: 7, expected: 8 }],
      })
    ).status,
    400,
  );
  assert.equal(
    (await post("/admin/consignment/counts", { ...t.payload(), lines: [] }))
      .status,
    400,
  );
  assert.equal(
    (
      await post("/admin/consignment/counts", {
        ...t.payload(),
        lines: [t.payload().lines[0], t.payload().lines[0]],
      })
    ).status,
    400,
  );
  assert.equal(
    (await request("/admin/consignment/counts", { auth: false })).status,
    401,
  );
  assert.equal(
    (
      await request("/admin/consignment/counts", {
        method: "POST",
        body: t.payload(),
        auth: false,
      })
    ).status,
    401,
  );
  assert.equal(
    (
      await post("/admin/consignment/counts", {
        ...t.payload(),
        stock_location_id: t.source.id,
      })
    ).status,
    404,
  );
  const now = Date.now(),
    body = t.payload([7, 0]),
    race = await Promise.all(
      Array.from({ length: 3 }, () => post("/admin/consignment/counts", body)),
    );
  const r = ok(race[0], 201).count;
  t.counts.push(r.id);
  for (const x of race) assert.equal(ok(x, 201).count.id, r.id);
  assert.ok(new Date(r.counted_at).getTime() >= now);
  assert.ok(new Date(r.counted_at).getTime() <= Date.now());
  assert.ok(r.creator.id && r.creator.name);
  assert.deepEqual(
    r.lines.map((l) => [l.expected, l.counted, l.variance]),
    [
      [8, 7, -1],
      [8, 0, -8],
    ],
  );
  assert.equal(
    (
      await post("/admin/consignment/counts", {
        ...body,
        lines: [{ ...body.lines[0], counted: 6 }, body.lines[1]],
      })
    ).status,
    409,
  );
  assert.equal(
    ok(
      await post("/admin/consignment/counts", {
        ...body,
        lines: body.lines.slice().reverse(),
      }),
      201,
    ).count.id,
    r.id,
  );
  for (const a of ["validate", "explain"]) {
    assert.equal(
      (
        await request(`/admin/consignment/counts/${r.id}/${a}`, {
          method: "POST",
          body: a === "explain" ? { reason: "human" } : {},
          auth: false,
        })
      ).status,
      401,
    );
    assert.equal((await action(r.id, a, { actor_id: "forged" })).status, 400);
  }
  assert.equal(
    (await action(r.id, "explain", { reason: "Confirmed loss" })).status,
    400,
  );
  const other = ok(
    await post("/admin/b2b/companies", {
      name: t.prefix + "other",
      slug: t.prefix + "other",
      currency_code: "eur",
    }),
    201,
  ).company;
  try {
    await db.query(
      "UPDATE consignment_company_stock_location SET b2b_company_id=$1 WHERE stock_location_id=$2",
      [other.id, target.id],
    );
    assert.equal((await action(r.id, "validate")).status, 400);
    assert.equal(
      (await action(r.id, "explain", { reason: "human" })).status,
      400,
    );
  } finally {
    await db.query(
      "UPDATE consignment_company_stock_location SET b2b_company_id=$1 WHERE stock_location_id=$2",
      [t.company.id, target.id],
    );
    await db.query("DELETE FROM b2b_company WHERE id=$1", [other.id]);
  }
  check(
    "strict schema/auth/forged actor-company-date-expected refusal, current Store ownership, real-clock server snapshot, counted0, multiple lines and concurrent canonical create replay",
  );
  // Real effect commit then custom receipt-save failure. Original snapshot stays8.
  const fixed = immutable(r);
  let undo = await fault(
    r.id,
    "consignment_stock_effect",
    `NEW.operation_id='${r.id}' AND NEW.applied`,
  );
  try {
    assert.equal((await action(r.id, "validate")).status, 500);
  } finally {
    await undo();
  }
  const effect = (
    await db.query(
      "SELECT * FROM consignment_stock_effect WHERE operation_id=$1",
      [r.id],
    )
  ).rows[0];
  assert.equal(effect.applied, false);
  assert.equal(
    Number(effect.evidence.after),
    effect.evidence.item === variants[0].inventory_item_id ? 7 : 0,
  );
  const appliedLevel = (
    await db.query(
      "SELECT * FROM inventory_level WHERE inventory_item_id=$1 AND location_id=$2 AND deleted_at IS NULL",
      [effect.evidence.item, target.id],
    )
  ).rows[0];
  assert.equal(
    appliedLevel.metadata.consignment_effects[effect.effect_key],
    effect.id,
  );
  assert.equal(
    (await post("/admin/consignment/counts", t.payload())).status,
    400,
  );
  assert.equal(
    (await post("/admin/consignment/sales-reports", t.body([1]))).status,
    400,
  );
  const validations = await Promise.all(
    Array.from({ length: 3 }, () => action(r.id, "validate")),
  );
  let validated = ok(validations[0]).count;
  for (const x of validations) assert.deepEqual(ok(x).count, validated);
  assert.equal(validated.status, "to_reconcile");
  assert.deepEqual(immutable(validated), fixed);
  assert.equal(await qty(), 7);
  assert.equal(await qty(1), 0);
  assert.equal(
    (
      await db.query(
        "SELECT count(*) FROM consignment_stock_effect WHERE operation_id=$1",
        [r.id],
      )
    ).rows[0].count,
    "2",
  );
  for (const reason of ["", "   ", null])
    assert.equal((await action(r.id, "explain", { reason })).status, 400);
  const reasons = await Promise.all(
    Array.from({ length: 3 }, () =>
      action(r.id, "explain", { reason: "Confirmed loss" }),
    ),
  );
  const resolved = ok(reasons[0]).count;
  for (const x of reasons) assert.deepEqual(ok(x).count, resolved);
  assert.equal(resolved.status, "resolved");
  assert.equal(resolved.explanation.reason, "Confirmed loss");
  assert.ok(resolved.explanation.actor.id && resolved.explanation.date);
  assert.deepEqual(immutable(resolved), fixed);
  assert.equal(await qty(), 7);
  assert.equal(await qty(1), 0);
  assert.equal(
    (await action(r.id, "explain", { reason: "Another reason" })).status,
    409,
  );
  assert.deepEqual(ok(await action(r.id, "validate")).count, resolved);
  assert.ok(
    [404, 405].includes(
      (await post(`/admin/consignment/counts/${r.id}`, { counted: 999 }))
        .status,
    ),
  );
  await assert.rejects(
    db.query(
      "UPDATE consignment_stock_count_line SET counted=99 WHERE count_id=$1",
      [r.id],
    ),
    /immutable/,
  );
  await assert.rejects(
    db.query("UPDATE consignment_stock_count SET snapshot='{}' WHERE id=$1", [
      r.id,
    ]),
    /immutable/,
  );
  const ops = ok(
    await request(`/admin/consignment/stores/${target.id}/operations`),
  ).operations;
  assert.ok(
    ops.some(
      (x) => x.id === r.id && x.type === "count" && x.status === "resolved",
    ),
  );
  check(
    "real native effect-before-custom-save fault, receipt-first recovery despite changed own snapshot, multi-line concurrent validate once, explicit immutable human explanation replay, zero second stock/Order effect, Query Operations and audit immutability",
  );
  const stale = await create([6]);
  await set(8);
  assert.equal((await action(stale.id, "validate")).status, 409);
  assert.equal(await qty(), 8);
  const reservation = ok(
    await post("/admin/reservations", {
      inventory_item_id: variants[0].inventory_item_id,
      location_id: target.id,
      quantity: 3,
    }),
  ).reservation;
  const reserved = await create([2]);
  assert.equal((await action(reserved.id, "validate")).status, 400);
  assert.equal(await qty(), 8);
  assert.equal(Number((await level()).reserved_quantity), 3);
  const keep = await create([4]);
  ok(await action(keep.id, "validate"));
  assert.equal(await qty(), 4);
  assert.equal(Number((await level()).reserved_quantity), 3);
  ok(
    await request("/admin/reservations/" + reservation.id, {
      method: "DELETE",
    }),
  );
  const zero = await create([4]);
  let z = ok(await action(zero.id, "validate")).count;
  assert.equal(z.status, "resolved");
  assert.equal(z.explanation, null);
  assert.equal(
    (await action(zero.id, "explain", { reason: "loss" })).status,
    400,
  );
  const finalFault = await create([3]);
  undo = await fault(
    finalFault.id,
    "consignment_stock_count",
    `NEW.id='${finalFault.id}' AND NEW.validated_at IS NOT NULL`,
  );
  try {
    assert.equal((await action(finalFault.id, "validate")).status, 500);
  } finally {
    await undo();
  }
  assert.equal(await qty(), 3);
  assert.equal(
    ok(await action(finalFault.id, "validate")).count.status,
    "to_reconcile",
  );
  assert.equal(await qty(), 3);
  assert.deepEqual(
    (await db.query('SELECT * FROM "order" ORDER BY id')).rows,
    baseline.order,
  );
  check(
    "stale native change409 before overwrite, reservation lower bound and preservation, zero variance resolved without fabricated reason, real native-applied before Count-status-save recovery",
  );
  // All count records are genuine current-time records. Guard fixture uses declared
  // future periods, not a fake elapsed future instant or backdated Count.
  const day = new Date().toISOString().slice(0, 10),
    next = new Date(Date.parse(day) + 86400000).toISOString().slice(0, 10),
    earlier = new Date(Date.parse(day) - 86400000).toISOString().slice(0, 10);
  const stockBefore = await qty(),
    ordersBefore = (
      await db.query(
        'SELECT id FROM "order" WHERE deleted_at IS NULL ORDER BY id',
      )
    ).rows;
  for (const period of [
    { period_start: earlier, period_end: earlier },
    { period_start: earlier, period_end: day },
    { period_start: day, period_end: next },
  ])
    assert.equal(
      (await post("/admin/consignment/sales-reports", t.body([1], period)))
        .status,
      400,
    );
  assert.equal(await qty(), stockBefore);
  assert.deepEqual(
    (
      await db.query(
        'SELECT id FROM "order" WHERE deleted_at IS NULL ORDER BY id',
      )
    ).rows,
    ordersBefore,
  );
  const future = t.body([1], { period_start: next, period_end: next });
  const sale = await t.create(future);
  const s = ok(await t.validate(sale.id)).report;
  assert.ok(s.order.id);
  assert.equal(await qty(), 2);
  const cutoff = await create([1]);
  ok(await action(cutoff.id, "validate"));
  ok(await action(cutoff.id, "explain", { reason: "Confirmed loss" }));
  // Same following-day period is now still later, so exercise a genuine processed
  // replay using another disposable store with pre-count same-day sale below.
  const second = await countsFixture({ sales: true });
  try {
    const b = second.body([5]),
      pre = await second.create(b),
      done = second.ok(await second.validate(pre.id)).report;
    const c = await second.createCount([2]);
    second.ok(await second.countAction(c.id, "validate"));
    second.ok(
      await second.countAction(c.id, "explain", { reason: "Confirmed loss" }),
    );
    const originalOrder = done.order.id;
    const idsBefore = (
      await second.db.query(
        'SELECT id FROM "order" WHERE deleted_at IS NULL ORDER BY id',
      )
    ).rows;
    assert.equal((await second.create(b)).order.id, originalOrder);
    assert.equal(
      second.ok(await second.validate(pre.id)).report.order.id,
      originalOrder,
    );
    assert.equal(
      (
        await second.post("/admin/consignment/sales-reports", {
          ...b,
          lines: [{ ...b.lines[0], quantity: 4 }],
        })
      ).status,
      409,
    );
    assert.equal(
      (await second.post("/admin/consignment/sales-reports", second.body([1])))
        .status,
      400,
    );
    assert.deepEqual(
      (
        await second.db.query(
          'SELECT id FROM "order" WHERE deleted_at IS NULL ORDER BY id',
        )
      ).rows,
      idsBefore,
    );
    assert.equal(
      (await second.levels()).find(
        (l) =>
          l.inventory_item_id === second.variants[0].inventory_item_id &&
          l.location_id === second.target.id,
      ).stocked_quantity,
      2,
    );
  } finally {
    await second.cleanup();
  }
  check(
    "real persisted Count inclusive UTC-day cutoff: earlier/overlapping NEW reports blocked after explanation; processed same-key sale returns SAME original native Order at lower stock, changed payload409; explicitly declared following-day future-period fixture allowed; no blocked/replayed inventory or Order effects",
  );
  // Pending sale: real debit then report status fault. Count refuses until recovery.
  const pendingFixture = await countsFixture({ sales: true });
  try {
    const b = pendingFixture.body([5]),
      sale = await pendingFixture.create(b);
    undo = await fault(
      sale.id,
      "consignment_sales_report",
      `NEW.id='${sale.id}' AND NEW.status='validated'`,
    );
    try {
      assert.equal((await pendingFixture.validate(sale.id)).status, 500);
    } finally {
      await undo();
    }
    assert.equal(
      (
        await pendingFixture.post(
          "/admin/consignment/counts",
          pendingFixture.payload(),
        )
      ).status,
      400,
    );
    const done = pendingFixture.ok(
      await pendingFixture.validate(sale.id),
    ).report;
    assert.ok(done.order.id);
    const c = await pendingFixture.createCount([2]);
    pendingFixture.ok(await pendingFixture.countAction(c.id, "validate"));
    assert.equal(
      pendingFixture.ok(await pendingFixture.validate(sale.id)).report.order.id,
      done.order.id,
    );
  } finally {
    await pendingFixture.cleanup();
  }
  check(
    "pending real native Order/debit requires completing sales recovery before Count; subsequent Count and processed Order replay safe",
  );
  // Original native fixtures never changed. Own disposable orders are removed by native service cleanup.
  const after = await protectedHistory();
  for (const tab of [
    "inventory_level",
    "consignment_request",
    "consignment_return",
    "refund",
    "payment_capture",
  ])
    assert.deepEqual(after[tab], baseline[tab]);
  const ownReportIds = (
    await db.query(
      "SELECT id FROM consignment_sales_report WHERE id=ANY($1) AND status='validated'",
      [t.reports],
    )
  ).rows
    .map((r) => r.id)
    .sort();
  const ownDeliveries = after.fulfillment.filter((f) =>
    t.reports.includes(f.metadata?.consignment_sales_report_id),
  );
  assert.deepEqual(
    ownDeliveries.map((f) => f.metadata.consignment_sales_report_id).sort(),
    ownReportIds,
  );
  assert.ok(
    ownDeliveries.every((f) => f.delivered_at && f.requires_shipping === false),
  );
  assert.deepEqual(
    after.fulfillment.filter(
      (f) => !t.reports.includes(f.metadata?.consignment_sales_report_id),
    ),
    baseline.fulfillment,
  );
  check(
    "Atlas8/North87 stock and original Request/Return/Fulfillment/payment histories preserved; no Atlas Count created",
  );
  await writeFile(
    episode + "/preuves/increment-06/counts-http.json",
    JSON.stringify(
      {
        at: new Date().toISOString(),
        checks,
        passed: checks.length,
        recovery:
          "Actual native Inventory commits followed by scoped PostgreSQL trigger exceptions on owned Consignment StockEffect.applied and Count.validated_at, plus SalesReport.status. No native SQL writes, fake clock, HTTP mocks or claimed process crash.",
        following_day:
          "Declared future-period fixture under inclusive UTC day schema; not real elapsed future history.",
      },
      null,
      2,
    ),
  );
} finally {
  await t.cleanup();
}
