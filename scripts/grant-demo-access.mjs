import assert from "node:assert/strict";
const base = process.env.BACKEND_URL || "http://127.0.0.1:9101";
assert.match(base, /^http:\/\/(127\.0\.0\.1|localhost):\d+$/);
const config = await (await fetch(base + "/demo/config")).json();
async function call(path, body, token, key) {
  const response = await fetch(base + path, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...(key ? { "x-publishable-api-key": key } : {}),
    },
    body: JSON.stringify(body),
  });
  const data = await response.json();
  assert.ok(response.ok, `${path}: ${response.status}`);
  return data;
}
const admin = await call("/auth/user/emailpass", {
  email: "demo-admin@example.test",
  password: "DemoAdmin!2026",
});
const alice = await call("/auth/customer/emailpass", config.alice);
const response = await fetch(base + "/store/customers/me", {
  headers: {
    authorization: `Bearer ${alice.token}`,
    "x-publishable-api-key": config.publishable_key,
  },
});
assert.equal(response.status, 200);
const { customer } = await response.json();
for (const id of Object.values(config.company_ids))
  await call(
    `/admin/b2b/companies/${id}/buyers`,
    { customer_id: customer.id },
    admin.token,
    config.publishable_key,
  );
console.log("Synthetic demo access restored for A and B.");
