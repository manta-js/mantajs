import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
const base = process.env.BACKEND_URL || "http://127.0.0.1:9101";
assert.match(base, /^http:\/\/(localhost|127\.0\.0\.1):\d+$/);
const tag = randomBytes(5).toString("hex");
let token;
const trace = [];
async function api(
  path,
  { method = "GET", body, status = 200, auth = token, key } = {},
) {
  const r = await fetch(base + path, {
    method,
    headers: {
      "content-type": "application/json",
      ...(auth ? { authorization: "Bearer " + auth } : {}),
      ...(key ? { "x-publishable-api-key": key } : {}),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const data = await r.json().catch(() => null);
  trace.push({ method, path, status: r.status });
  assert.equal(
    r.status,
    status,
    `${path}: ${JSON.stringify(data)?.slice(0, 300)}`,
  );
  return data;
}
const search = (q) =>
  api("/admin/b2b/companies?" + new URLSearchParams({ q, limit: "100" }));
async function until(fn, predicate, label) {
  let value;
  for (let i = 0; i < 100; i++) {
    value = await fn();
    if (predicate(value)) return value;
    await new Promise((r) => setTimeout(r, 50));
  }
  throw Error(
    label + " did not converge: " + JSON.stringify(value)?.slice(0, 300),
  );
}
await mkdir("artifacts/company-search-normalization", { recursive: true });
try {
  token = (
    await api("/auth/user/emailpass", {
      method: "POST",
      auth: null,
      body: { email: "demo-admin@example.test", password: "DemoAdmin!2026" },
    })
  ).token;
  const companies = [];
  // No billing address, buyer or email: the name alone must recover the typo.
  for (const [i, name] of [
    "Maison Émeraude",
    "Émeraude Distribution",
    "Émeraude Diffusion",
    "Cypress Tools",
  ].entries())
    companies.push(
      (
        await api("/admin/b2b/companies", {
          method: "POST",
          status: 201,
          body: {
            name,
            slug: `normalization-${tag}-${i}`,
            currency_code: "eur",
          },
        })
      ).company,
    );
  const expected = companies.slice(0, 3),
    control = companies[3];
  await until(
    () => search("emeraude"),
    (r) => expected.every((c) => r.companies.some((row) => row.id === c.id)),
    "new name-only fixtures",
  );
  const results = [];
  for (const q of [
    "emeraude",
    "emeraud",
    "emraud",
    "emraude",
    "emerude",
    "emreude",
    "emeraudee",
    "ÉMRAUD",
    "e\u0301mraud",
  ]) {
    const r = await search(q);
    for (const c of expected)
      assert.ok(
        r.companies.some((row) => row.id === c.id),
        q + " missed " + c.name,
      );
    assert.ok(
      !r.companies.some((row) => row.id === control.id),
      q + " returned the unrelated control",
    );
    const unrelated = r.companies.filter((row) => !/émeraude/i.test(row.name));
    assert.deepEqual(
      unrelated,
      [],
      q + " returned unrelated names in the demo dataset",
    );
    for (const c of expected)
      assert.equal(
        r.companies.find((row) => row.id === c.id).name,
        c.name,
        "Display spelling must survive",
      );
    for (const row of r.companies)
      for (const field of [
        "normalized_name",
        "normalized_city",
        "contact_text",
        "buyer_ids",
        "customer_ids",
        "address_ids",
      ])
        assert.ok(!(field in row), field + " leaked");
    results.push({
      q,
      count: r.count,
      expectedNamesFound: expected.map((c) => c.name),
      unrelatedNames: unrelated.map((c) => c.name),
    });
  }
  assert.equal((await search("zzqxv")).count, 0);
  const company = expected[1];
  await api("/admin/b2b/companies/" + company.id, {
    method: "POST",
    body: { name: "Saphir Distribution" },
  });
  await until(
    () => search("emraud"),
    (r) => !r.companies.some((row) => row.id === company.id),
    "old normalized name removed after update",
  );
  await until(
    () => search("saphir"),
    (r) => r.companies.some((row) => row.id === company.id),
    "new normalized name indexed after update",
  );
  await api("/admin/b2b/companies/" + company.id, {
    method: "POST",
    body: { name: company.name },
  });
  await until(
    () => search("ÉMRAUD"),
    (r) => r.companies.some((row) => row.id === company.id),
    "restored accented name indexed",
  );
  const global = await api(
    "/admin/search?" +
      new URLSearchParams({
        entity: "b2b_company",
        q: "Émeraude",
        limit: "100",
      }),
  );
  const group = global.results.find((g) => g.entity === "b2b_company");
  assert.ok(
    group && expected.every((c) => group.data.some((row) => row.id === c.id)),
  );
  for (const field of [
    "normalized_name",
    "normalized_city",
    "contact_text",
    "buyer_ids",
    "customer_ids",
    "address_ids",
  ])
    assert.ok(
      !JSON.stringify(global).includes('"' + field + '"'),
      field + " leaked from global Admin search",
    );
  const config = await api("/demo/config");
  await api("/store/search", {
    method: "POST",
    auth: null,
    key: config.publishable_key,
    status: 404,
    body: { entity: "b2b_company", filters: { q: "emraud" } },
  });
  const result = {
    captured_at: new Date().toISOString(),
    companies,
    results,
    unrelatedQueryReturnedZero: true,
    eventUpdates: true,
    displayPreserved: true,
    privateFieldsOmitted: true,
    storeSearchDenied: true,
    trace,
  };
  await writeFile(
    "artifacts/company-search-normalization/result.json",
    JSON.stringify(result, null, 2),
  );
  console.log(
    JSON.stringify({
      variants: results.length,
      nameOnlyCompanies: expected.length,
      unrelatedResults: 0,
      eventUpdates: true,
      privateFieldsOmitted: true,
    }),
  );
} catch (e) {
  await writeFile(
    "artifacts/company-search-normalization/failure.json",
    JSON.stringify({ tag, trace }, null, 2),
  );
  console.error(e.stack || e);
  process.exitCode = 1;
}
