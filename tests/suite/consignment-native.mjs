import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import path from "node:path";
const {api,database,checkpoint,episode,fixture}=await import(process.argv[2]);
const client = await database();
const request = await api();
const prefix = `consignment-test-${Date.now()}`;
const companies = [],
  locations = [],
  checks = [];
let apiKey, customerId;
const customerEmail = prefix + "@example.test";
const check = (name) => checks.push(name);
async function company(suffix) {
  const response = await request("/admin/b2b/companies", {
    method: "POST",
    body: {
      name: `${prefix}-${suffix}`,
      slug: `${prefix}-${suffix}`,
      currency_code: "eur",
    },
  });
  assert.equal(response.status, 201, JSON.stringify(response));
  companies.push(response.data.company.id);
  return response.data.company.id;
}
async function location(suffix) {
  const response = await request("/admin/stock-locations", {
    method: "POST",
    body: { name: `${prefix}-${suffix}` },
  });
  assert.equal(response.status, 200, JSON.stringify(response));
  locations.push(response.data.stock_location.id);
  return response.data.stock_location.id;
}
const attach = (company_id, stock_location_id) =>
  request("/admin/consignment/stores", {
    method: "POST",
    body: { company_id, stock_location_id },
  });
try {
  const before = await checkpoint(client);
  assert.equal(
    (await request("/admin/consignment/stores", { auth: false })).status,
    401,
  );
  assert.equal(
    (
      await request("/admin/consignment/stores", {
        method: "POST",
        body: {},
        auth: false,
      })
    ).status,
    401,
  );
  check("unauthenticated list and mutation rejected");
  const list = await request("/admin/consignment/stores");
  assert.equal(list.status, 200, JSON.stringify(list));
  check("new list endpoint");
  const a = await company("a"),
    b = await company("b");
  const x = await location("x"),
    y = await location("y"),
    z = await location("z"),
    plain = await location("plain"),
    disabled = await location("non-consignment");
  assert.equal(
    (
      await request("/admin/consignment/stores", {
        method: "POST",
        body: { company_id: a, stock_location_id: x, is_consignment: true },
      })
    ).status,
    400,
  );
  check("strict validated input");
  assert.equal((await attach("missing-company", x)).status, 404);
  assert.equal((await attach(a, "missing-location")).status, 404);
  check("missing company and location rejected");
  assert.equal(
    (await attach(a, fixture.locations["Warehouse North"].id)).status,
    400,
  );
  check("web stock refused");
  const initial = await attach(a, x);
  assert.equal(initial.status, 200, JSON.stringify(initial));
  assert.equal(initial.data.store.company.id, a);
  assert.equal(initial.data.store.last_sales_period, null);
  for (let i = 0; i < 3; i++) assert.equal((await attach(a, x)).status, 200);
  assert.equal((await attach(b, x)).status, 400);
  check("attach, replay, another company refused");
  const same = await Promise.all(Array.from({ length: 8 }, () => attach(a, y)));
  assert.ok(
    same.every((r) => r.status === 200),
    JSON.stringify(same),
  );
  check("8 concurrent same-company attachments");
  const conflict = await Promise.all([attach(a, z), attach(b, z)]);
  assert.deepEqual(conflict.map((r) => r.status).sort(), [200, 400]);
  check("concurrent conflicting attachments");
  await client.query(
    "INSERT INTO consignment_company_stock_location (id,b2b_company_id,stock_location_id,is_consignment) VALUES ($1,$2,$3,false)",
    [prefix, a, disabled],
  );
  for (const id of [
    "missing-location",
    "not/a/location",
    plain,
    disabled,
    fixture.locations["Warehouse North"].id,
  ]) {
    for (const suffix of ["", "/stock"])
      assert.equal(
        (
          await request(
            `/admin/consignment/stores/${encodeURIComponent(id)}${suffix}`,
          )
        ).status,
        404,
      );
  }
  check(
    "unknown, invalid, unlinked, false-role and web detail/stock do not leak",
  );
  assert.equal((await attach(a, disabled)).status, 200);
  check("existing false-role link promoted");
  const rows = (
    await client.query(
      "SELECT * FROM consignment_company_stock_location WHERE stock_location_id=ANY($1) AND deleted_at IS NULL",
      [locations],
    )
  ).rows;
  assert.equal(rows.length, 4);
  assert.ok(rows.every((r) => r.is_consignment === true));
  assert.equal(rows.find((r) => r.stock_location_id === x).b2b_company_id, a);
  check("DB extra column and unique rows persisted");
  await assert.rejects(
    client.query(
      "INSERT INTO consignment_company_stock_location (id,b2b_company_id,stock_location_id,is_consignment) VALUES ($1,$2,$3,true)",
      [prefix + "conflict", b, x],
    ),
    (e) => e.code === "23505",
  );
  check("database uniqueness rejects conflicting raw insertion");
  const detail = await request(`/admin/consignment/stores/${x}`);
  assert.equal(detail.status, 200);
  assert.equal(detail.data.store.name, prefix + "-x");
  const stock = await request(`/admin/consignment/stores/${x}/stock`);
  assert.equal(stock.status, 200, JSON.stringify(stock));
  assert.deepEqual(stock.data.stock, []);
  check("detail reread and empty native stock");
  // Test native inventory joins using a disposable store, without changing Atlas associations.
  const level = await request(
    `/admin/inventory-items/${fixture.inventory_item_id}/location-levels`,
    { method: "POST", body: { location_id: x, stocked_quantity: 0 } },
  );
  assert.equal(level.status, 200, JSON.stringify(level));
  const withStock = await request(`/admin/consignment/stores/${x}/stock`);
  assert.equal(withStock.status, 200, JSON.stringify(withStock));
  assert.deepEqual(withStock.data.stock, [
    { product: "Basket Runner", variant: "Basket Runner 42", quantity: 0 },
  ]);
  check("Product, Variant and native Quantity zero");
  const key = await request("/admin/api-keys", {
    method: "POST",
    body: { title: prefix, type: "publishable" },
  });
  assert.equal(key.status, 200);
  apiKey = key.data.api_key;
  for (const route of [
    "/admin/b2b/companies",
    "/admin/b2b/companies/unknown",
    "/store/b2b/me/companies",
    "/store/b2b/companies/unknown/orders",
  ])
    assert.equal(
      (
        await request(route, {
          auth: false,
          headers: { "x-publishable-api-key": apiKey.token },
        })
      ).status,
      401,
    );
  check("Core authenticated boundaries preserved");
  const password = "TestOnly-" + crypto.randomUUID();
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
      "x-publishable-api-key": apiKey.token,
    },
    body: { email: customerEmail, first_name: "Test", last_name: "Buyer" },
  });
  assert.equal(account.status, 200);
  customerId = account.data.customer.id;
  const customerLogin = await request("/auth/customer/emailpass", {
    method: "POST",
    auth: false,
    body: { email: customerEmail, password },
  });
  assert.equal(customerLogin.status, 200);
  const buyerHeaders = {
    authorization: `Bearer ${customerLogin.data.token}`,
    "x-publishable-api-key": apiKey.token,
  };
  const buyerGet = (route) =>
    request(route, { auth: false, headers: buyerHeaders });
  for (const id of [a, b])
    assert.equal(
      (
        await request(`/admin/b2b/companies/${id}/buyers`, {
          method: "POST",
          body: { customer_id: customerId },
        })
      ).status,
      201,
    );
  assert.equal(
    (await buyerGet("/store/b2b/me/companies")).data.companies.length,
    2,
  );
  assert.equal((await buyerGet(`/store/b2b/companies/${a}`)).status, 200);
  assert.equal(
    (
      await request(`/admin/b2b/companies/${a}/buyers/${customerId}`, {
        method: "DELETE",
      })
    ).status,
    204,
  );
  assert.equal((await buyerGet(`/store/b2b/companies/${a}`)).status, 403);
  assert.equal((await buyerGet(`/store/b2b/companies/${b}`)).status, 200);
  assert.deepEqual(
    (await buyerGet("/store/b2b/me/companies")).data.companies.map((c) => c.id),
    [b],
  );
  assert.equal((await buyerGet("/store/b2b/companies/unknown")).status, 403);
  check(
    "real customer login, independent Company access and revocation with existing bearer token",
  );
  const forged = await request("/store/carts", {
    method: "POST",
    auth: false,
    headers: buyerHeaders,
    body: {
      region_id: fixture.region_id,
      metadata: { b2b_context: { company_id: b, customer_id: customerId } },
    },
  });
  assert.equal(forged.status, 403);
  check("native cart rejects forged B2B context");

  const after = await checkpoint(client);
  for (const table of [
    "inventory_item",
    "product",
    "product_variant",
    "sales_channel_stock_location",
  ])
    assert.deepEqual(after[table], before[table]);
  assert.deepEqual(
    after.inventory_level.filter((r) => !locations.includes(r.location_id)),
    before.inventory_level,
  );
  check("fixture stock and native business rows unchanged");
  await writeFile(
    path.join(
      episode,
      "preuves/increment-06/increment-01-http-regression.json",
    ),
    JSON.stringify(
      { checked_at: new Date().toISOString(), checks, passed: checks.length },
      null,
      2,
    ) + "\n",
  );
  console.log(`PASS ${checks.length} focused integration groups`);
} finally {
  // Only records whose IDs this run created; never remove the fixture or other test runs.
  await client.query(
    "DELETE FROM consignment_company_stock_location WHERE stock_location_id=ANY($1)",
    [locations],
  );
  const testLevels = (
    await client.query(
      "SELECT location_id FROM inventory_level WHERE location_id=ANY($1) AND deleted_at IS NULL",
      [locations],
    )
  ).rows;
  for (const level of testLevels)
    assert.equal(
      (
        await request(
          `/admin/inventory-items/${fixture.inventory_item_id}/location-levels/${level.location_id}`,
          { method: "DELETE" },
        )
      ).status,
      200,
    );
  for (const id of locations) {
    const removed = await request(`/admin/stock-locations/${id}`, {
      method: "DELETE",
    });
    assert.equal(removed.status, 200);
  }
  // Customer cleanup belongs to the owning disposable database runner.
  // The native account-removal workflow can return 404 during teardown;
  // it is outside the Consignment behavior asserted by this test.
  await client.query("DELETE FROM b2b_buyer WHERE company_id=ANY($1)", [
    companies,
  ]);
  await client.query("DELETE FROM b2b_company WHERE id=ANY($1)", [companies]);
  const identities = await client.query(
    "DELETE FROM provider_identity WHERE entity_id=$1 AND provider=$2 RETURNING auth_identity_id",
    [customerEmail, "emailpass"],
  );
  for (const row of identities.rows)
    await client.query("DELETE FROM auth_identity WHERE id=$1", [
      row.auth_identity_id,
    ]);
  if (apiKey) {
    assert.equal(
      (await request(`/admin/api-keys/${apiKey.id}/revoke`, { method: "POST" }))
        .status,
      200,
    );
    assert.equal(
      (await request(`/admin/api-keys/${apiKey.id}`, { method: "DELETE" }))
        .status,
      200,
    );
  }
  await client.end();
}
