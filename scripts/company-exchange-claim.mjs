import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
const base = process.env.BACKEND_URL || "http://127.0.0.1:9102";
assert.match(base, /^http:\/\/(127\.0\.0\.1|localhost):\d+$/);
let token,
  checks = 0;
const trace = [];
async function api(path, body, expected = 200) {
  const response = await fetch(base + path, {
    method: body ? "POST" : "GET",
    headers: {
      "content-type": "application/json",
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const data = await response.json();
  checks++;
  trace.push({ path, status: response.status });
  assert.equal(response.status, expected, `${path}: ${JSON.stringify(data)}`);
  return data;
}
const fixture = await api("/demo/config");
token = (
  await api("/auth/user/emailpass", {
    email: "demo-admin@example.test",
    password: "DemoAdmin!2026",
  })
).token;
const results = [];
for (const kind of ["exchange", "claim"]) {
  const order = (
    await api(
      "/admin/b2b/orders",
      {
        company_id: fixture.company_ids.A,
        email: "native-proof@example.test",
        shipping_phone: "+33123456789",
        region_id: fixture.region_id,
        sales_channel_id: fixture.sales_channel_id,
        items: [{ variant_id: fixture.variant_id, quantity: 1 }],
      },
      201,
    )
  ).order;
  const snapshot = JSON.stringify(order.b2b_context.snapshot);
  const fulfilled = (
    await api(
      `/admin/orders/${order.id}/fulfillments?fields=id,*fulfillments`,
      {
        items: [{ id: order.items[0].id, quantity: 1 }],
        shipping_option_id: fixture.shipping_option_id,
        no_notification: true,
      },
    )
  ).order;
  assert.ok(fulfilled.fulfillments.length);
  const prefix = `/admin/${kind === "exchange" ? "exchanges" : "claims"}`;
  const resource = (
    await api(prefix, {
      order_id: order.id,
      ...(kind === "claim" ? { type: "replace" } : {}),
    })
  )[kind];
  assert.equal(resource.order_id, order.id);
  await api(
    `${prefix}/${resource.id}/${kind === "claim" ? "claim-items" : "inbound/items"}`,
    {
      items: [
        {
          id: order.items[0].id,
          quantity: 1,
          ...(kind === "claim" ? { reason: "production_failure" } : {}),
        },
      ],
    },
  );
  const preview = (
    await api(`${prefix}/${resource.id}/outbound/items`, {
      items: [{ variant_id: fixture.variant_id, quantity: 1 }],
    })
  ).order_preview;
  assert.ok(
    preview.items.some(
      (item) =>
        item.variant_id === fixture.variant_id &&
        Number(item.unit_price) === 80,
    ),
    "replacement item uses company price",
  );
  await api(`${prefix}/${resource.id}/outbound/shipping-method`, {
    shipping_option_id: fixture.shipping_option_id,
  });
  await api(`${prefix}/${resource.id}/request`, { no_notification: true });
  const after = (await api(`/admin/b2b/orders/${order.id}`)).order;
  assert.equal(after.b2b_context.company_id, fixture.company_ids.A);
  assert.equal(JSON.stringify(after.b2b_context.snapshot), snapshot);
  assert.ok(after.items.every((item) => Number(item.unit_price) === 80));
  const native = (await api(`${prefix}/${resource.id}`))[kind];
  assert.equal(native.order_id, order.id);
  assert.equal(native.id, resource.id);
  results.push({
    kind,
    order_id: order.id,
    resource_id: resource.id,
    price: 80,
    snapshot_preserved: true,
  });
}
await mkdir("artifacts/b2b-core-v2", { recursive: true });
await writeFile(
  "artifacts/b2b-core-v2/exchange-claim.json",
  JSON.stringify(
    {
      result: "passed",
      checks,
      trace,
      results,
      scope:
        "Native replacement request confirmation and company prices/attribution; replacement delivery and return reception are not asserted here.",
    },
    null,
    2,
  ),
);
console.log(
  `PASS ${checks} HTTP checks: native exchange and replacement claim requests preserve company prices/attribution`,
);
