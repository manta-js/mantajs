import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
const base = process.env.BACKEND_URL || "http://127.0.0.1:9101";
assert.match(base, /^http:\/\/(localhost|127\.0\.0\.1):\d+$/);
let token,
  checks = 0;
const trace = [];
const tag = randomBytes(6).toString("hex");
async function api(
  path,
  { method = "GET", body, status = 200, auth = token, key } = {},
) {
  const r = await fetch(base + path, {
    method,
    headers: {
      "content-type": "application/json",
      ...(auth ? { authorization: `Bearer ${auth}` } : {}),
      ...(key ? { "x-publishable-api-key": key } : {}),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const data = await r.json().catch(() => null);
  trace.push({ path, method, status: r.status });
  assert.ok(
    (Array.isArray(status) ? status : [status]).includes(r.status),
    `${method} ${path}: ${r.status} ${JSON.stringify(data)?.slice(0, 600)}`,
  );
  checks++;
  return data;
}
const list = (params) =>
  api("/admin/b2b/companies?" + new URLSearchParams(params));
async function until(fn, predicate, label) {
  let last;
  for (let i = 0; i < 100; i++) {
    last = await fn();
    if (predicate(last)) return last;
    await new Promise((r) => setTimeout(r, 100));
  }
  throw Error(
    "Search did not converge: " +
      label +
      " " +
      JSON.stringify(last)?.slice(0, 700),
  );
}
const address = {
  label: "Directory " + tag,
  first_name: "Camille",
  last_name: "Martin",
  company: "Les Ateliers du Rivage",
  address_1: "12 Test Street",
  postal_code: "75011",
  city: "Paris",
  country_code: "fr",
  phone: "+33612345678",
};
try {
  token = (
    await api("/auth/user/emailpass", {
      method: "POST",
      auth: null,
      body: { email: "demo-admin@example.test", password: "DemoAdmin!2026" },
    })
  ).token;
  const definitions = [
    ["Maison Émeraude", "eur", "Paris", "fr", "active"],
    ["Birch Harbor", "gbp", "Bristol", "gb", "active"],
    ["Émeraude Distribution", "eur", "Lyon", "fr", "active"],
    ["Northline Supply", "usd", "Portland", "us", "suspended"],
  ];
  const companies = [];
  for (let i = 0; i < definitions.length; i++) {
    const [name, currency_code, city, country_code, status] = definitions[i];
    companies.push(
      (
        await api("/admin/b2b/companies", {
          method: "POST",
          status: 201,
          body: {
            name,
            slug: "directory-" + tag + "-" + i,
            currency_code,
            status,
            billing_address: {
              ...address,
              company: i === 0 ? address.company : name,
              first_name: i === 0 ? "Camille" : "Avery",
              last_name: i === 0 ? "Martin" : "Taylor",
              city,
              country_code,
            },
          },
        })
      ).company,
    );
  }
  const [c1, c2, c3, c4] = companies;
  const path = (c) => "/admin/b2b/companies/" + c.id;
  const has = (r, c) => r.companies.some((x) => x.id === c.id);
  await until(
    () => list({ q: tag }),
    (r) => r.count === 4,
    "new company events",
  );
  const customer = (
    await api("/admin/customers", {
      method: "POST",
      body: {
        first_name: "Camille",
        last_name: "Dubois",
        email: "camille." + tag + "@emeraude.example.test",
      },
    })
  ).customer;
  await api(path(c1) + "/buyers", {
    method: "POST",
    status: 201,
    body: { customer_id: customer.id },
  });
  for (const term of [
    "emeraude",
    "Émeraude",
    "emeraud",
    "camille dubois",
    customer.email,
    "rivage",
    "martin",
    "+33612345678",
    "Paris",
  ])
    await until(
      () => list({ q: tag + " " + term }),
      (r) => has(r, c1),
      "query " + term,
    );
  let matches = await list({ q: tag + " emeraude" });
  assert.equal(matches.count, 2);
  assert.ok(has(matches, c1) && has(matches, c3));
  const exact = await list({ q: tag + ' "Maison Émeraude"' });
  assert.ok(has(exact, c1));
  const france = await list({ q: tag, country_code: "fr" });
  assert.equal(france.count, 2);
  assert.ok(france.companies.every((c) => c.country_code === "fr"));
  const intersection = await list({
    q: tag,
    country_code: "fr",
    city: "Paris",
    currency_code: "eur",
    status: "active",
  });
  assert.equal(intersection.count, 1);
  assert.equal(intersection.companies[0].id, c1.id);
  assert.equal(intersection.companies[0].city, "Paris");
  assert.equal(intersection.companies[0].buyer_count, 1);
  assert.equal(intersection.companies[0].order_count, 0);
  const all = await list({ q: tag, order: "name", limit: "100" });
  const paged = [];
  for (let offset = 0; offset < 4; offset++) {
    const r = await list({
      q: tag,
      order: "name",
      limit: "1",
      offset: String(offset),
    });
    assert.equal(r.count, 4);
    assert.equal(r.companies.length, 1);
    paged.push(r.companies[0].id);
  }
  assert.deepEqual(
    paged,
    all.companies.map((c) => c.id),
  );
  assert.equal(new Set(paged).size, 4);
  const options = await api("/admin/b2b/companies/filter-options");
  for (const country of ["fr", "gb", "us"])
    assert.ok(options.countries.includes(country));
  for (const city of ["Paris", "Bristol", "Lyon", "Portland"])
    assert.ok(options.cities.includes(city));
  for (const currency of ["eur", "gbp", "usd"])
    assert.ok(options.currencies.includes(currency));
  const previousEmail = customer.email;
  customer.email = "camille.lefevre." + tag + "@emeraude.example.test";
  await api("/admin/customers/" + customer.id, {
    method: "POST",
    body: {
      first_name: "Camille",
      last_name: "Lefevre",
      email: customer.email,
    },
  });
  await until(
    () => list({ q: customer.email }),
    (r) => has(r, c1) && r.count === 1,
    "updated customer email indexed",
  );
  await until(
    () => list({ q: tag + " lefevre" }),
    (r) => has(r, c1),
    "customer name update",
  );
  await until(
    () => list({ q: previousEmail }),
    (r) => !has(r, c1),
    "old customer email removed",
  );
  await api(path(c1) + "/buyers/" + customer.id, {
    method: "DELETE",
    status: 204,
  });
  await until(
    () => list({ q: tag + " " + customer.email }),
    (r) => !has(r, c1),
    "revoked contact no longer searchable",
  );
  await api(path(c1) + "/buyers", {
    method: "POST",
    status: 201,
    body: { customer_id: customer.id },
  });
  await until(
    () => list({ q: tag + " " + customer.email }),
    (r) => has(r, c1),
    "restored customer assignment",
  );
  await api(path(c1) + "/billing-address", {
    method: "POST",
    body: { ...address, city: "Nantes" },
  });
  await until(
    () => list({ q: tag, city: "Nantes" }),
    (r) => has(r, c1),
    "billing location update",
  );
  await until(
    () => list({ q: tag, city: "Paris" }),
    (r) => !has(r, c1),
    "old billing city removed",
  );
  // Restore a readable billing location for the browser review.
  await api(path(c1) + "/billing-address", { method: "POST", body: address });
  await until(
    () => list({ q: tag, city: "Paris" }),
    (r) => has(r, c1),
    "billing location restored",
  );
  const config = await api("/demo/config");
  const publicSearch = await api("/store/search", {
    method: "POST",
    auth: null,
    key: config.publishable_key,
    status: 404,
    body: { entity: "b2b_company", filters: { q: tag } },
  });
  assert.ok(!JSON.stringify(publicSearch).includes(customer.email));
  const a = (await list({ q: "Company A", limit: "100" })).companies.find(
    (c) => c.id === config.company_ids.A,
  );
  assert.ok(a);
  const historical = [];
  for (let offset = 0; ; offset += 100) {
    const page = await api(
      "/admin/b2b/companies/" + a.id + "/orders?limit=100&offset=" + offset,
    );
    historical.push(...page.orders);
    if (offset + 100 >= page.count) break;
  }
  const nativeOrders = [];
  for (let i = 0; i < historical.length; i += 100) {
    const params = new URLSearchParams({ limit: "100", fields: "id,status" });
    for (const order of historical.slice(i, i + 100))
      params.append("id[]", order.id);
    nativeOrders.push(...(await api("/admin/orders?" + params)).orders);
  }
  // Native Admin Orders excludes drafts; canceled placed orders are excluded here.
  const placed = nativeOrders.filter((o) => o.status !== "canceled");
  assert.equal(a.order_count, placed.length);
  assert.ok(a.order_count > 0);
  assert.ok(
    !JSON.stringify(await list({ q: tag })).includes(customer.email),
    "Contact text never leaks into table response",
  );
  const fixture = {
    tag,
    companies,
    customer,
    config,
    checks,
    trace,
    captured_at: new Date().toISOString(),
  };
  await mkdir("artifacts/company-directory", { recursive: true });
  await writeFile(
    "artifacts/company-directory/fixture.json",
    JSON.stringify(fixture, null, 2),
  );
  console.log(
    JSON.stringify({
      checks,
      companies: companies.map((c) => ({ id: c.id, name: c.name })),
      nativeSearch: "search-postgres",
      privateIndex: true,
      existingOrderCount: a.order_count,
    }),
  );
} catch (e) {
  console.error(e.stack || e.message);
  await writeFile(
    "artifacts/company-directory/failed-trace.json",
    JSON.stringify({ tag, trace }, null, 2),
  );
  process.exitCode = 1;
}
