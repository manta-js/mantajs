import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import {
  api,
  database,
  episode,
  fixture,
} from "../../../tests/consignment/environment.mjs";
const db = await database(),
  request = await api(),
  prefix = `request-test-${Date.now()}`;
const checks = [],
  companies = [],
  locations = [],
  requests = [];
let product, customer, key, customerEmail;
const check = (name) => {
  checks.push(name);
  console.log("PASS", name);
};
const post = (route, body = {}) => request(route, { method: "POST", body });
async function company(s) {
  const r = await post("/admin/b2b/companies", {
    name: `${prefix}-${s}`,
    slug: `${prefix}-${s}`,
    currency_code: "eur",
  });
  assert.equal(r.status, 201, JSON.stringify(r));
  companies.push(r.data.company.id);
  return r.data.company.id;
}
async function location(s) {
  const r = await post("/admin/stock-locations", { name: `${prefix}-${s}` });
  assert.equal(r.status, 200, JSON.stringify(r));
  locations.push(r.data.stock_location.id);
  return r.data.stock_location.id;
}
async function inventory() {
  const out = {};
  for (const table of ["inventory_level", "reservation_item"])
    out[table] = (await db.query(`SELECT * FROM ${table} ORDER BY id`)).rows;
  return JSON.stringify(out);
}
async function create(lines, extras = {}) {
  const body = {
    stock_location_id: locations[0],
    operation_key: crypto.randomUUID(),
    lines,
    ...extras,
  };
  const r = await post("/admin/consignment/requests", body);
  if (r.status === 201 && !requests.includes(r.data.request.id))
    requests.push(r.data.request.id);
  return { r, body };
}
const action = (id, name, body = {}) =>
  post(`/admin/consignment/requests/${id}/${name}`, body);
const ok = (r) => {
  assert.equal(r.status, 200, JSON.stringify(r));
  return r.data.request;
};
const atlasBefore = await request(
  `/admin/consignment/stores/${fixture.locations["Atlas Centre"].id}/operations`,
);
try {
  const c = await company("a"),
    other = await company("b"),
    loc = await location("store"),
    plain = await location("plain");
  assert.equal(
    (
      await post("/admin/consignment/stores", {
        company_id: c,
        stock_location_id: loc,
      })
    ).status,
    200,
  );
  const prod = await post("/admin/products", {
    title: prefix,
    handle: prefix,
    options: [{ title: "Size", values: ["One", "Two"] }],
    variants: [
      {
        title: "First variant",
        sku: prefix + "-one",
        options: { Size: "One" },
        manage_inventory: false,
        prices: [],
      },
      {
        title: "Second variant",
        sku: prefix + "-two",
        options: { Size: "Two" },
        manage_inventory: false,
        prices: [],
      },
    ],
  });
  assert.equal(prod.status, 200, JSON.stringify(prod));
  product = prod.data.product;
  const v = product.variants;
  assert.equal(v.length, 2);
  const lines = v.map((variant, i) => ({
    variant_id: variant.id,
    quantity: i + 2,
  }));
  const baseline = await inventory();
  const sameStock = async () =>
    assert.equal(
      await inventory(),
      baseline,
      "Native levels and reservations must be byte-for-byte unchanged",
    );
  for (const q of [0, -1, 1.5, "2", null, 2147483648])
    assert.equal(
      (await create([{ variant_id: v[0].id, quantity: q }])).r.status,
      400,
    );
  for (const bad of [
    [],
    [{ variant_id: "missing", quantity: 1 }],
    [{ quantity: 1 }],
    [
      { variant_id: v[0].id, quantity: 1 },
      { variant_id: "missing", quantity: 2 },
    ],
    [
      { variant_id: v[0].id, quantity: 1 },
      { variant_id: v[0].id, quantity: 2 },
    ],
  ])
    assert.equal((await create(bad)).r.status, 400);
  for (const extra of [
    { actor_id: "forged" },
    { creator_id: "forged" },
    { company_id: other },
    { approval_snapshot: {} },
    { status: "approved" },
    { extra: true },
    { operation_key: "bad" },
  ])
    assert.equal((await create(lines, extra)).r.status, 400);
  assert.equal(
    (await create(lines, { stock_location_id: plain })).r.status,
    404,
  );
  assert.equal(
    (await create(lines, { stock_location_id: "missing" })).r.status,
    404,
  );
  check(
    "strict create: all quantities, every variant, duplicate lines, forged actor/company and malformed content rejected",
  );
  const { r, body } = await create(lines);
  assert.equal(r.status, 201, JSON.stringify(r));
  let row = r.data.request;
  const id = row.id;
  assert.equal(row.status, "draft");
  assert.equal(row.company.id, c);
  assert.equal(row.store.id, loc);
  assert.equal(row.lines.length, 2);
  assert.deepEqual(
    row.lines.map((l) => l.quantity),
    [2, 3],
  );
  assert.ok(row.lines.every((l) => l.product === prefix && l.variant));
  const nativeActor = (await request("/admin/users/me")).data.user;
  assert.ok(nativeActor.id);
  const saved = (
    await db.query("SELECT * FROM consignment_request WHERE id=$1", [id])
  ).rows[0];
  assert.equal(saved.creator_id, nativeActor.id);
  const replay = await post("/admin/consignment/requests", body);
  assert.equal(replay.status, 201, JSON.stringify(replay));
  assert.equal(replay.data.request.id, id);
  assert.equal(
    (
      await post("/admin/consignment/requests", {
        ...body,
        lines: [{ variant_id: v[0].id, quantity: 99 }],
      })
    ).status,
    400,
  );
  const parallelBody = { ...body, operation_key: crypto.randomUUID() };
  const parallel = await Promise.all(
    Array.from({ length: 6 }, () =>
      post("/admin/consignment/requests", parallelBody),
    ),
  );
  assert.ok(
    parallel.every((r) => r.status === 201),
    JSON.stringify(parallel),
  );
  assert.equal(new Set(parallel.map((r) => r.data.request.id)).size, 1);
  requests.push(parallel[0].data.request.id);
  assert.equal(
    (
      await db.query(
        "SELECT count(*) FROM consignment_request_line WHERE request_id=$1",
        [id],
      )
    ).rows[0].count,
    "2",
  );
  assert.equal(
    (
      await db.query(
        "SELECT count(*) FROM consignment_request_line WHERE request_id=$1",
        [parallel[0].data.request.id],
      )
    ).rows[0].count,
    "2",
  );
  await assert.rejects(
    db.query(
      "UPDATE consignment_request_line SET quantity=0 WHERE request_id=$1",
      [id],
    ),
    /consignment_positive_quantity/,
  );
  await db.query(
    "UPDATE consignment_company_stock_location SET is_consignment=false WHERE stock_location_id=$1",
    [loc],
  );
  assert.equal((await action(id, "submit")).status, 404);
  await db.query(
    "UPDATE consignment_company_stock_location SET is_consignment=true WHERE stock_location_id=$1",
    [loc],
  );
  check(
    "multi-line Query persistence, derived Company, native authenticated creator, stable key and concurrent create replay",
  );
  for (const name of ["approve", "reject"])
    assert.equal(
      (await action(id, name, name === "reject" ? { reason: "No" } : {}))
        .status,
      400,
    );
  for (const extras of [
    { actor_id: "forged" },
    { company_id: other },
    { reason: "unexpected" },
  ])
    assert.equal((await action(id, "submit", extras)).status, 400);
  row = ok(await action(id, "submit"));
  assert.equal(row.status, "submitted");
  await sameStock();
  const submitDate = (
    await db.query("SELECT submitted_at FROM consignment_request WHERE id=$1", [
      id,
    ])
  ).rows[0].submitted_at;
  ok(await action(id, "submit"));
  assert.deepEqual(
    (
      await db.query(
        "SELECT submitted_at FROM consignment_request WHERE id=$1",
        [id],
      )
    ).rows[0].submitted_at,
    submitDate,
  );
  for (const body of [
    {},
    { reason: "" },
    { reason: "   " },
    { reason: 123 },
    { reason: "No", actor_id: "forged" },
  ])
    assert.equal((await action(id, "reject", body)).status, 400);
  const before = new Date();
  row = ok(await action(id, "approve"));
  const after = new Date();
  assert.equal(row.status, "approved");
  assert.equal(
    row.approval.actor.name,
    [nativeActor.first_name, nativeActor.last_name].filter(Boolean).join(" "),
  );
  assert.ok(
    new Date(row.approval.date) >= before &&
      new Date(row.approval.date) <= after,
  );
  const frozen = JSON.stringify(row);
  const approval = JSON.stringify(row.approval);
  const persisted = (
    await db.query("SELECT * FROM consignment_request WHERE id=$1", [id])
  ).rows[0];
  assert.equal(persisted.decision_actor_id, nativeActor.id);
  assert.equal(persisted.approval_snapshot.lines.length, 2);
  assert.equal(JSON.stringify(ok(await action(id, "approve"))), frozen);
  assert.equal(
    (await action(id, "reject", { reason: "Too late" })).status,
    400,
  );
  assert.equal((await action(id, "submit")).status, 400);
  await sameStock();
  check(
    "Draft → Submitted → Approved, forbidden transitions, required reason, stable UTC facts and real native actor",
  );
  await assert.rejects(
    db.query(
      "UPDATE consignment_request SET approval_snapshot=$1 WHERE id=$2",
      [{}, id],
    ),
    /immutable/,
  );
  await assert.rejects(
    db.query(
      "UPDATE consignment_request_line SET quantity=0 WHERE request_id=$1",
      [id],
    ),
  );
  await assert.rejects(
    db.query("DELETE FROM consignment_request_line WHERE request_id=$1", [id]),
    /immutable/,
  );
  await assert.rejects(
    db.query(
      "INSERT INTO consignment_request_line (id,request_id,variant_id,quantity,position) VALUES ($1,$2,$3,1,4)",
      [prefix + "line", id, "missing"],
    ),
    /immutable/,
  );
  await db.query(
    "UPDATE consignment_company_stock_location SET b2b_company_id=$1 WHERE stock_location_id=$2",
    [other, loc],
  );
  assert.equal(
    (await request(`/admin/consignment/requests/${id}`)).data.request.company
      .id,
    c,
  );
  for (const name of ["submit", "approve", "reject", "cancel"])
    assert.equal(
      (await action(id, name, name === "reject" ? { reason: "No" } : {}))
        .status,
      400,
    );
  await db.query(
    "UPDATE consignment_company_stock_location SET b2b_company_id=$1 WHERE stock_location_id=$2",
    [c, loc],
  );
  // Changing current partner and catalog labels must not rewrite approved history.
  await db.query("UPDATE b2b_company SET name=$1 WHERE id=$2", [
    prefix + " renamed",
    c,
  ]);
  assert.equal(
    (
      await post(`/admin/products/${product.id}/variants/${v[0].id}`, {
        title: "Changed title",
      })
    ).status,
    200,
  );
  let history = (await request(`/admin/consignment/requests/${id}`)).data
    .request;
  assert.equal(JSON.stringify(history), frozen);
  row = ok(await action(id, "cancel"));
  assert.equal(row.status, "cancelled");
  assert.equal(JSON.stringify(row.approval), approval);
  assert.equal(JSON.stringify(row.lines), JSON.stringify(history.lines));
  const cancelDate = row.cancelled_at;
  assert.equal(ok(await action(id, "cancel")).cancelled_at, cancelDate);
  assert.equal((await action(id, "approve")).status, 400);
  await sameStock();
  check(
    "immutable snapshot on relink, catalog/Company rename, retry and cancellation; ownership mismatch blocks every action",
  );
  for (const initial of ["draft", "submitted"]) {
    const { r } = await create(lines);
    assert.equal(r.status, 201);
    if (initial === "submitted") ok(await action(r.data.request.id, "submit"));
    assert.equal(
      ok(await action(r.data.request.id, "cancel")).status,
      "cancelled",
    );
    assert.equal((await action(r.data.request.id, "submit")).status, 400);
  }
  const reject = (await create(lines)).r;
  const rid = reject.data.request.id;
  ok(await action(rid, "submit"));
  const rejected = ok(
    await action(rid, "reject", { reason: "Store does not need these items" }),
  );
  assert.equal(rejected.rejection.reason, "Store does not need these items");
  assert.equal(rejected.rejection.actor.name, row.approval.actor.name);
  assert.equal(
    JSON.stringify(
      ok(
        await action(rid, "reject", {
          reason: "Store does not need these items",
        }),
      ),
    ),
    JSON.stringify(rejected),
  );
  assert.equal(
    (await action(rid, "reject", { reason: "Different reason" })).status,
    400,
  );
  for (const a of ["approve", "submit", "cancel"])
    assert.equal((await action(rid, a)).status, 400);
  await sameStock();
  check(
    "draft/submitted cancellation and rejection reason/actor/date/replay/terminal rules",
  );
  for (let i = 0; i < 6; i++) {
    const race = (await create(lines)).r;
    assert.equal(race.status, 201);
    const raceId = race.data.request.id;
    ok(await action(raceId, "submit"));
    const names = ["approve", "reject", "cancel"];
    const ordered = [...names.slice(i % 3), ...names.slice(0, i % 3)];
    const results = await Promise.all(
      ordered.map((name) =>
        action(
          raceId,
          name,
          name === "reject" ? { reason: "Concurrent rejection" } : {},
        ),
      ),
    );
    assert.ok(
      results.every((r) => [200, 400].includes(r.status)),
      JSON.stringify(results),
    );
    const final = (await request(`/admin/consignment/requests/${raceId}`)).data
      .request;
    assert.ok(["approved", "rejected", "cancelled"].includes(final.status));
    assert.ok(results.some((r) => r.status === 200));
    const fact = (
      await db.query(
        "SELECT decision_at,decision_actor_id,approval_snapshot FROM consignment_request WHERE id=$1",
        [raceId],
      )
    ).rows[0];
    assert.ok(
      !fact.approval_snapshot || fact.decision_actor_id === nativeActor.id,
    );
    if (final.status === "cancelled" && fact.approval_snapshot)
      assert.ok(final.approval);
    await sameStock();
  }
  check(
    "six concurrent approve/reject/cancel conflicts: one persisted decision, no overwritten snapshot and no inventory change",
  );
  const listed = ok(await request(`/admin/consignment/requests/${id}`));
  assert.equal(listed.lines.length, 2);
  const operations = await request(
    `/admin/consignment/stores/${loc}/operations`,
  );
  assert.equal(operations.status, 200);
  assert.equal(operations.data.count, requests.length);
  assert.ok(operations.data.requests.every((r) => r.store.id === loc));
  assert.deepEqual(
    (
      await request(
        `/admin/consignment/stores/${fixture.locations["Atlas Centre"].id}/operations`,
      )
    ).data,
    atlasBefore.data,
  );
  for (const q of [prefix, v[1].title, v[1].sku]) {
    const s = await request(
      "/admin/consignment/variants?q=" + encodeURIComponent(q),
    );
    assert.equal(s.status, 200, JSON.stringify(s));
    assert.ok(s.data.variants.some((r) => r.id === v[1].id));
  }
  check(
    "real product/title/SKU search and store operations Query list/detail reread",
  );
  key = (await post("/admin/api-keys", { title: prefix, type: "publishable" }))
    .data.api_key;
  customerEmail = prefix + "@example.test";
  const password = crypto.randomUUID();
  const registration = await request("/auth/customer/emailpass/register", {
    method: "POST",
    auth: false,
    body: { email: customerEmail, password },
  });
  assert.equal(registration.status, 200);
  const account = await request("/store/customers", {
    method: "POST",
    auth: false,
    headers: {
      authorization: `Bearer ${registration.data.token}`,
      "x-publishable-api-key": key.token,
    },
    body: { email: customerEmail },
  });
  assert.equal(account.status, 200);
  customer = account.data.customer.id;
  const login = await request("/auth/customer/emailpass", {
    method: "POST",
    auth: false,
    body: { email: customerEmail, password },
  });
  assert.equal(login.status, 200);
  for (const [route, method, body] of [
    ["/admin/consignment/requests", "GET"],
    ["/admin/consignment/requests", "POST", {}],
    [`/admin/consignment/requests/${id}`, "GET"],
    [`/admin/consignment/requests/${id}/approve`, "POST", {}],
    [`/admin/consignment/stores/${loc}/operations`, "GET"],
    ["/admin/consignment/variants", "GET"],
  ]) {
    for (const headers of [
      {},
      { authorization: `Bearer ${login.data.token}` },
      { "x-publishable-api-key": key.token },
    ])
      assert.equal(
        (await request(route, { method, body, auth: false, headers })).status,
        401,
      );
  }
  await sameStock();
  check(
    "Admin-only boundary rejects unauthenticated, customer bearer and publishable key; native inventory levels/reservations byte-identical throughout",
  );
  await writeFile(
    path.join(
      episode,
      `preuves/${process.env.CONSIGNMENT_PROOF_INCREMENT || "increment-06"}/${process.env.CONSIGNMENT_REQUEST_PROOF || "http-integration"}.json`,
    ),
    JSON.stringify(
      {
        at: new Date().toISOString(),
        passed: checks.length,
        checks,
        inventory_unchanged: true,
      },
      null,
      2,
    ),
  );
  console.log(`PASS ${checks.length} increment-2 HTTP groups`);
} finally {
  await db.query("DELETE FROM consignment_request WHERE id=ANY($1)", [
    requests,
  ]);
  await db.query(
    "DELETE FROM consignment_company_stock_location WHERE stock_location_id=ANY($1)",
    [locations],
  );
  for (const id of locations)
    assert.equal(
      (await request(`/admin/stock-locations/${id}`, { method: "DELETE" }))
        .status,
      200,
    );
  if (product)
    assert.equal(
      (await request(`/admin/products/${product.id}`, { method: "DELETE" }))
        .status,
      200,
    );
  await db.query("DELETE FROM b2b_company WHERE id=ANY($1)", [companies]);
  if (customer)
    await request(`/admin/customers/${customer}`, { method: "DELETE" });
  if (customerEmail) {
    const identities = await db.query(
      "DELETE FROM provider_identity WHERE entity_id=$1 RETURNING auth_identity_id",
      [customerEmail],
    );
    for (const i of identities.rows)
      await db.query("DELETE FROM auth_identity WHERE id=$1", [
        i.auth_identity_id,
      ]);
  }
  if (key) {
    await post(`/admin/api-keys/${key.id}/revoke`);
    await request(`/admin/api-keys/${key.id}`, { method: "DELETE" });
  }
  await db.end();
}
