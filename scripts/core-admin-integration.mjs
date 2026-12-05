import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
const base = process.env.BACKEND_URL || "http://127.0.0.1:9101";
assert.match(base, /^http:\/\/(localhost|127\.0\.0\.1):\d+$/);
let token,
  publishableKey,
  checks = 0;
const trace = [];
async function api(
  path,
  { method = "GET", body, status = 200, auth = token } = {},
) {
  const r = await fetch(base + path, {
    method,
    headers: {
      "content-type": "application/json",
      ...(publishableKey ? { "x-publishable-api-key": publishableKey } : {}),
      ...(auth ? { authorization: `Bearer ${auth}` } : {}),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const data = await r.json().catch(() => null);
  trace.push({ method, path, status: r.status });
  assert.ok(
    (Array.isArray(status) ? status : [status]).includes(r.status),
    `${method} ${path}: ${r.status} ${JSON.stringify(data)?.slice(0, 400)}`,
  );
  checks++;
  return data;
}
async function indexedList(path, ready) {
  for (let attempt = 0; attempt < 100; attempt++) {
    const result = await api(path);
    if (ready(result)) return result;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error("Company search index did not converge: " + path);
}
const address = {
  label: "Head office",
  first_name: "Camille",
  last_name: "Martin",
  company: "Atelier Rivage",
  address_1: "12 Test Street",
  address_2: null,
  city: "Paris",
  postal_code: "75011",
  country_code: "fr",
  province: null,
  phone: null,
};
const slug = "admin-core-proof-" + Date.now();
try {
  token = (
    await api("/auth/user/emailpass", {
      method: "POST",
      auth: null,
      body: { email: "demo-admin@example.test", password: "DemoAdmin!2026" },
    })
  ).token;
  const initial = await api("/admin/b2b/companies?limit=1&offset=0&order=name");
  assert.equal(initial.limit, 1);
  assert.equal(initial.offset, 0);
  assert.ok(initial.companies.length <= 1);
  assert.ok(initial.count >= 2);
  const a = (
    await api("/admin/b2b/companies", {
      method: "POST",
      status: 201,
      body: {
        name: "Admin core proof A",
        slug: slug + "-a",
        currency_code: "eur",
        billing_address: address,
      },
    })
  ).company;
  const b = (
    await api("/admin/b2b/companies", {
      method: "POST",
      status: 201,
      body: {
        name: "Admin core proof B",
        slug: slug + "-b",
        currency_code: "usd",
        billing_address: address,
      },
    })
  ).company;
  const p = (id) => `/admin/b2b/companies/${id}`;
  const singleton = await api(p(a.id) + "/billing-address");
  assert.ok(singleton.address?.id);
  assert.equal(singleton.address.kind, "billing");
  const search = await indexedList(
    "/admin/b2b/companies?q=" + slug + "&limit=1&offset=1&order=name",
    (result) => result.count === 2 && result.companies[0]?.id === b.id,
  );
  assert.equal(search.count, 2);
  assert.equal(search.companies.length, 1);
  assert.equal(search.companies[0].id, b.id);
  await api(p(b.id), { method: "POST", body: { status: "suspended" } });
  assert.equal((await api(p(b.id))).company.currency_code, "usd");
  await api(p(b.id), {
    method: "POST",
    body: { name: "Admin core proof B updated" },
  });
  const preserved = (await api(p(b.id))).company;
  assert.equal(preserved.status, "suspended");
  assert.equal(preserved.currency_code, "usd");
  const active = await indexedList(
    "/admin/b2b/companies?q=" + slug + "&status=active",
    (result) =>
      result.companies.length === 1 && result.companies[0].id === a.id,
  );
  assert.deepEqual(
    active.companies.map((c) => c.id),
    [a.id],
  );
  await api(p(a.id) + "/addresses", {
    method: "POST",
    body: { ...address, kind: "billing" },
    status: [400, 409],
  });
  const updated = await api(p(a.id) + "/billing-address", {
    method: "POST",
    body: { ...address, address_1: "14 Test Street" },
  });
  assert.equal(updated.address.id, singleton.address.id);
  assert.equal(updated.address.address_1, "14 Test Street");
  const billing = await api(p(a.id) + "/addresses?kind=billing");
  assert.equal(billing.addresses.length, 1);
  const shipping = (
    await api(p(a.id) + "/addresses", {
      method: "POST",
      status: 201,
      body: { ...address, kind: "shipping", label: "Paris shop" },
    })
  ).address;
  const shipping2 = (
    await api(p(a.id) + "/addresses", {
      method: "POST",
      status: 201,
      body: { ...address, kind: "shipping", label: "Lyon shop", city: "Lyon" },
    })
  ).address;
  const paged = await api(
    p(a.id) + "/addresses?kind=shipping&limit=1&offset=1",
  );
  assert.equal(paged.count, 2);
  assert.equal(paged.addresses.length, 1);
  assert.equal(paged.offset, 1);
  await api(p(a.id) + `/addresses/${shipping.id}`, {
    method: "POST",
    body: { city: "Bordeaux" },
  });
  assert.equal(
    (await api(p(a.id) + "/addresses?kind=shipping")).addresses.find(
      (s) => s.id === shipping.id,
    ).city,
    "Bordeaux",
  );
  const preservedContact = (
    await api(p(a.id) + "/addresses?kind=shipping")
  ).addresses.find((s) => s.id === shipping.id);
  assert.equal(preservedContact.first_name, "Camille");
  assert.equal(preservedContact.last_name, "Martin");
  assert.equal(preservedContact.company, "Atelier Rivage");
  await api(p(a.id) + `/addresses/${shipping.id}`, {
    method: "POST",
    body: { kind: "billing" },
    status: [400, 409],
  });
  for (const method of ["POST", "DELETE"])
    await api(p(b.id) + `/addresses/${shipping.id}`, {
      method,
      ...(method === "POST" ? { body: { city: "Forbidden" } } : {}),
      status: 404,
    });
  await api(p(a.id) + `/addresses/${shipping2.id}`, {
    method: "DELETE",
    status: [200, 204],
  });
  assert.equal((await api(p(a.id) + "/addresses?kind=shipping")).count, 1);
  const customers = await api("/admin/customers?q=alice@example.test&limit=5");
  const alice = customers.customers.find(
    (c) => c.email === "alice@example.test",
  );
  assert.ok(alice);
  await api(p(a.id) + "/buyers", {
    method: "POST",
    status: 201,
    body: { customer_id: alice.id },
  });
  let employees = await api(p(a.id) + "/buyers?limit=1&offset=0");
  assert.equal(employees.count, 1);
  assert.equal(employees.buyers[0].customer.email, "alice@example.test");
  await api(p(a.id) + `/buyers/${alice.id}`, { method: "DELETE", status: 204 });
  employees = await api(p(a.id) + "/buyers?active=true");
  assert.equal(employees.buyers.filter((x) => x.active).length, 0);
  // The retired informative assignment API must no longer be routable.
  await api(p(a.id) + "/sales-representatives", { status: 404 });
  await api(p(a.id) + "/sales-representatives", {
    method: "POST", body: { user_id: "user_missing" }, status: 404,
  });
  await api(p(a.id) + "/sales-representatives/user_missing", {
    method: "DELETE", status: 404,
  });
  const orders = await api(p(a.id) + "/orders?limit=5&offset=0");
  assert.deepEqual(orders.orders, []);
  assert.equal(orders.count, 0);
  const config = await api("/demo/config");
  publishableKey = config.publishable_key;
  await api(p(a.id) + "/buyers", {
    method: "POST",
    status: 201,
    body: { customer_id: alice.id },
  });
  await api(p(a.id) + "/billing-address", {
    method: "POST",
    body: { ...address, province: "fr-idf" },
  });
  await api(p(a.id) + `/addresses/${shipping.id}`, {
    method: "POST",
    body: { province: "fr-ara" },
  });
  const buyerToken = (
    await api("/auth/customer/emailpass", {
      method: "POST",
      auth: null,
      body: config.alice,
    })
  ).token;
  const nativeCart = (
    await api(`/store/b2b/companies/${a.id}/carts`, {
      method: "POST",
      status: 201,
      auth: buyerToken,
      body: {
        region_id: config.region_id,
        sales_channel_id: config.sales_channel_id,
        address_id: shipping.id,
      },
    })
  ).cart;
  assert.equal(nativeCart.billing_address.province, "fr-idf");
  assert.equal(nativeCart.shipping_address.province, "fr-ara");
  const empty = (
    await api("/admin/b2b/companies", {
      method: "POST",
      status: 201,
      body: {
        name: "Concurrent billing proof",
        slug: slug + "-concurrency",
        currency_code: "eur",
      },
    })
  ).company;
  const upsertRaceCompany = (
    await api("/admin/b2b/companies", {
      method: "POST",
      status: 201,
      body: {
        name: "Billing upsert proof",
        slug: slug + "-upsert",
        currency_code: "eur",
      },
    })
  ).company;
  const upserts = await Promise.all(
    [1, 2].map((i) =>
      api(p(upsertRaceCompany.id) + "/billing-address", {
        method: "POST",
        status: 200,
        body: { ...address, label: "Billing " + i },
      }),
    ),
  );
  assert.equal(upserts[0].address.id, upserts[1].address.id);
  const races = await Promise.all(
    [1, 2].map((i) =>
      api(p(empty.id) + "/addresses", {
        method: "POST",
        status: [201, 400, 409],
        body: { ...address, kind: "billing", label: "Concurrent " + i },
      }),
    ),
  );
  const raceStored = await api(p(empty.id) + "/addresses?kind=billing");
  assert.equal(raceStored.count, 1);
  assert.equal(raceStored.addresses.length, 1);
  await api(p(a.id), { auth: null, status: 401 });
  await api(p(a.id) + "/billing-address", { auth: null, status: 401 });
  await mkdir("artifacts/core-admin-native", { recursive: true });
  await writeFile(
    "artifacts/core-admin-native/result.json",
    JSON.stringify(
      { checks, trace, company_ids: [a.id, b.id, empty.id], slug },
      null,
      2,
    ),
  );
  console.log(
    `PASS ${checks} native HTTP assertions: server pagination/search/status, company+billing, singleton updates/concurrency, shipping CRUD/ownership, employees, retired assignment routes, orders, authentication.`,
  );
} catch (e) {
  console.error(e.message);
  process.exitCode = 1;
} finally {
  if (token) {
    const owned = await api("/admin/b2b/companies?q=" + slug);
    for (const company of owned.companies.filter((c) =>
      c.slug.startsWith(slug),
    )) {
      const { buyers } = await api(`/admin/b2b/companies/${company.id}/buyers`);
      for (const buyer of buyers)
        await api(
          `/admin/b2b/companies/${company.id}/buyers/${buyer.customer_id}`,
          { method: "DELETE", status: 204 },
        );
    }
  }
}
