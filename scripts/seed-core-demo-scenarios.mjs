import assert from "node:assert/strict";
import { readFile, writeFile, mkdir } from "node:fs/promises";
const base = process.env.BACKEND_URL || "http://127.0.0.1:9102";
assert.match(base, /^http:\/\/(127\.0\.0\.1|localhost):\d+$/);
let token;
async function api(path, method = "GET", body) {
  const response = await fetch(base + path, {
    method,
    headers: {
      "content-type": "application/json",
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const data = await response.json();
  assert.ok(
    response.ok,
    `${method} ${path}: ${response.status} ${JSON.stringify(data)}`,
  );
  return data;
}
const fixture = await api("/demo/config");
assert.equal(
  fixture.core_demo,
  true,
  "Only the isolated Core demonstration may receive these scenarios",
);
token = (
  await api("/auth/user/emailpass", "POST", {
    email: "demo-admin@example.test",
    password: "DemoAdmin!2026",
  })
).token;
const groupName = "Retail partners";
let group = (
  await api(
    `/admin/b2b/company-groups?q=${encodeURIComponent(groupName)}&limit=100`,
  )
).company_groups.find((row) => row.name === groupName);
if (!group)
  group = (
    await api("/admin/b2b/company-groups", "POST", {
      name: groupName,
      description:
        "Demo company audience: Company A shares the retail partner conditions.",
    })
  ).company_group;
await api(`/admin/b2b/company-groups/${group.id}/companies`, "POST", {
  company_ids: [fixture.company_ids.A],
});
const lists = (await api("/admin/price-lists?limit=100")).price_lists;
let priceList =
  lists.find((row) => row.title === "Retail partners Demo Prices") ||
  lists.find((row) => row.title === "Company A Demo Prices");
if (!priceList)
  priceList = (
    await api("/admin/price-lists", "POST", {
      title: "Retail partners Demo Prices",
      description: "Company-group demo pricing",
      type: "override",
      status: "active",
      prices: [
        { variant_id: fixture.variant_id, currency_code: "eur", amount: 80 },
      ],
    })
  ).price_list;
await api(`/admin/price-lists/${priceList.id}`, "POST", {
  title: "Retail partners Demo Prices",
});
await api(`/admin/b2b/price-lists/${priceList.id}/audience`, "POST", {
  company_ids: [],
  company_group_ids: [group.id],
});
const vipName = "Personal VIP demo";
let vip = (
  await api(`/admin/customer-groups?q=${encodeURIComponent(vipName)}&limit=100`)
).customer_groups.find((row) => row.name === vipName);
if (!vip)
  vip = (await api("/admin/customer-groups", "POST", { name: vipName }))
    .customer_group;
const customers = (
  await api(`/admin/customers?email=${encodeURIComponent(fixture.alice.email)}`)
).customers;
assert.equal(customers.length, 1);
await api(`/admin/customer-groups/${vip.id}/customers`, "POST", {
  add: [customers[0].id],
  remove: [],
});
for (const [code, attribute, values, value] of [
  ["B2B10", "company_group_ids", [group.id], 10],
  ["PERSO5", "customer.groups.id", [vip.id], 5],
]) {
  const exists = (await api(`/admin/promotions?code=${code}`)).promotions.find(
    (row) => row.code === code,
  );
  if (!exists)
    await api("/admin/promotions", "POST", {
      code,
      type: "standard",
      status: "active",
      is_automatic: false,
      rules: [{ attribute, operator: "in", values }],
      application_method: {
        type: "percentage",
        target_type: "items",
        allocation: "across",
        value,
      },
    });
}
const file = "apps/core-demo/.demo.json";
const data = JSON.parse(await readFile(file, "utf8"));
data.colleague = {
  email: "colleague@example.test",
  password: "ColleagueDemo!2026",
};
data.core_scenarios = {
  guest_price: 100,
  personal_price: 100,
  company_a_price: 80,
  company_b_price: 65,
  company_code: "B2B10",
  personal_code: "PERSO5",
};
await writeFile(file, JSON.stringify(data, null, 2), { mode: 0o600 });
await mkdir("artifacts/b2b-core-v2", { recursive: true });
await writeFile(
  "artifacts/b2b-core-v2/scenarios.json",
  JSON.stringify(
    {
      result: "seeded",
      company_group_id: group.id,
      personal_group_id: vip.id,
      price_list_id: priceList.id,
      core_scenarios: data.core_scenarios,
    },
    null,
    2,
  ),
);
console.log(
  "Core demo scenarios ready: personal100EUR, company-groupA80EUR, companyB65EUR, B2B10 and PERSO5",
);
