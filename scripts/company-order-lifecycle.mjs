import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
const base = process.env.BACKEND_URL || "http://127.0.0.1:9101";
assert.match(base, /^http:\/\/(127\.0\.0\.1|localhost):\d+$/);
let admin,
  alice,
  bob,
  key,
  checks = 0;
const trace = [];
async function api(
  path,
  { method = "GET", body, auth = admin, status = 200 } = {},
) {
  const r = await fetch(base + path, {
    method,
    headers: {
      "content-type": "application/json",
      ...(key ? { "x-publishable-api-key": key } : {}),
      ...(auth ? { authorization: `Bearer ${auth}` } : {}),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const data = await r.json().catch(() => null);
  checks++;
  trace.push({ path, method, status: r.status });
  assert.ok(
    (Array.isArray(status) ? status : [status]).includes(r.status),
    `${method} ${path}: ${r.status} ${JSON.stringify(data)?.slice(0, 600)}`,
  );
  return data;
}
const fixture = await api("/demo/config", { auth: null });
key = fixture.publishable_key;
admin = (
  await api("/auth/user/emailpass", {
    method: "POST",
    auth: null,
    body: { email: "demo-admin@example.test", password: "DemoAdmin!2026" },
  })
).token;
alice = (
  await api("/auth/customer/emailpass", {
    method: "POST",
    auth: null,
    body: fixture.alice,
  })
).token;
const aliceCustomer = (await api("/store/customers/me", { auth: alice }))
  .customer;
const credentials = {
  email: "colleague@example.test",
  password: "ColleagueDemo!2026",
};
const registered = await api("/auth/customer/emailpass/register", {
  method: "POST",
  auth: null,
  body: credentials,
  status: [200, 400, 401],
});
if (registered.token) {
  bob = registered.token;
  await api("/store/customers", {
    method: "POST",
    auth: bob,
    body: {
      email: credentials.email,
      first_name: "Camille",
      last_name: "Durand",
    },
  });
}
bob = (
  await api("/auth/customer/emailpass", {
    method: "POST",
    auth: null,
    body: credentials,
  })
).token;
const colleague = (await api("/store/customers/me", { auth: bob })).customer;
const A = fixture.company_ids.A,
  p = `/store/b2b/companies/${A}`;
for (const customer of [aliceCustomer, colleague])
  await api(`/admin/b2b/companies/${A}/buyers`, {
    method: "POST",
    status: 201,
    body: { customer_id: customer.id },
  });
let cart = (
  await api(p + "/carts", {
    method: "POST",
    auth: alice,
    status: 201,
    body: {
      region_id: fixture.region_id,
      sales_channel_id: fixture.sales_channel_id,
      email: "shared-proof@example.test",
      shipping_address: { phone: "+33123456789" },
    },
  })
).cart;
try {
  cart = (
    await api(p + `/carts/${cart.id}/line-items`, {
      method: "POST",
      auth: alice,
      body: { variant_id: fixture.variant_id, quantity: 1 },
    })
  ).cart;
  await api(`/admin/b2b/companies/${A}/buyers/${aliceCustomer.id}`, {
    method: "DELETE",
    status: 204,
  });
  await api(p + `/carts/${cart.id}`, { auth: alice, status: [403, 404] });
  cart = (
    await api(p + `/carts/${cart.id}/line-items/${cart.items[0].id}`, {
      method: "POST",
      auth: bob,
      body: { quantity: 2 },
    })
  ).cart;
  assert.equal(cart.customer_id, aliceCustomer.id);
  assert.equal(cart.items[0].unit_price, 80);
  const shared = await api(p + "/carts?limit=1", { auth: bob });
  assert.ok(shared.count > 0);
  assert.equal(shared.limit, 1);
  const options = await api(p + `/carts/${cart.id}/shipping-options`, {
    auth: bob,
  });
  assert.ok(
    options.shipping_options.some((o) => o.id === fixture.shipping_option_id),
  );
  await api(p + `/carts/${cart.id}/shipping-methods`, {
    method: "POST",
    auth: bob,
    body: { option_id: fixture.shipping_option_id },
  });
  await api(p + `/carts/${cart.id}/payment-sessions`, {
    method: "POST",
    auth: bob,
    body: { provider_id: "pp_system_default" },
  });
  const placed = (
    await api(p + `/carts/${cart.id}/complete`, {
      method: "POST",
      auth: bob,
      body: {},
    })
  ).order;
  const replay = (
    await api(p + `/carts/${cart.id}/complete`, {
      method: "POST",
      auth: bob,
      body: {},
    })
  ).order;
  assert.equal(replay.id, placed.id);
  const detail = (await api(`/admin/b2b/orders/${placed.id}`)).order;
  assert.equal(detail.b2b_context.customer_id, aliceCustomer.id);
  assert.equal(detail.b2b_context.placed_by_actor_id, colleague.id);
  assert.equal((await api(`/admin/orders?id[]=${placed.id}`)).count, 0);
  assert.equal(
    (
      await api(
        `/admin/b2b/orders?company_id=${A}&display_id=${placed.display_id}`,
      )
    ).count,
    1,
  );
  await api(`/store/orders/${placed.id}`, { auth: bob, status: [403, 404] });
  await api(`/admin/b2b/companies/${A}/buyers`, {
    method: "POST",
    status: 201,
    body: { customer_id: aliceCustomer.id },
  });
  const competing = (
    await api(p + "/carts", {
      method: "POST",
      auth: alice,
      status: 201,
      body: {
        region_id: fixture.region_id,
        sales_channel_id: fixture.sales_channel_id,
        email: "concurrent-proof@example.test",
        shipping_address: { phone: "+33123456789" },
      },
    })
  ).cart;
  await api(p + `/carts/${competing.id}/line-items`, {
    method: "POST",
    auth: alice,
    body: { variant_id: fixture.variant_id, quantity: 1 },
  });
  await api(p + `/carts/${competing.id}/shipping-methods`, {
    method: "POST",
    auth: alice,
    body: { option_id: fixture.shipping_option_id },
  });
  await api(p + `/carts/${competing.id}/payment-sessions`, {
    method: "POST",
    auth: alice,
    body: { provider_id: "pp_system_default" },
  });
  const completions = [];
  await Promise.all(
    [
      { token: alice, id: aliceCustomer.id },
      { token: bob, id: colleague.id },
    ].map(async (actor) => {
      const result = await api(p + `/carts/${competing.id}/complete`, {
        method: "POST",
        auth: actor.token,
        body: {},
      });
      completions.push({ actor: actor.id, order: result.order });
    }),
  );
  assert.equal(
    completions[0].order.id,
    completions[1].order.id,
    "simultaneous actors create one native Order",
  );
  const concurrentContext = (
    await api(`/admin/b2b/orders/${completions[0].order.id}/context`)
  ).b2b_context;
  assert.equal(
    concurrentContext.placed_by_actor_id,
    completions[0].actor,
    "first completion retains its placing actor",
  );
  await api(p + `/carts/${competing.id}/complete`, {
    method: "POST",
    auth: completions[0].actor === aliceCustomer.id ? bob : alice,
    body: {},
  });
  assert.equal(
    (await api(`/admin/b2b/orders/${completions[0].order.id}/context`))
      .b2b_context.placed_by_actor_id,
    concurrentContext.placed_by_actor_id,
    "other actor replay cannot replace placement",
  );
  const beforeRejectedOrderCount = (
    await api(`/admin/b2b/orders?company_id=${A}&limit=1`)
  ).count;
  // Company order lines reserve on the B2B route; the native route keeps the rest.
  const reservationCounts = async () => [
    (await api("/admin/reservations?limit=1")).count,
    (await api("/admin/b2b/reservations?limit=1")).count,
  ];
  const beforeRejectedReservations = await reservationCounts();
  await api("/admin/b2b/orders", {
    method: "POST",
    status: 400,
    body: {
      company_id: A,
      email: "native-proof@example.test",
      shipping_phone: "+33123456789",
      region_id: fixture.region_id,
      sales_channel_id: fixture.sales_channel_id,
      items: [{ variant_id: fixture.variant_id, quantity: 1000000000 }],
    },
  });
  assert.equal(
    (await api(`/admin/b2b/orders?company_id=${A}&limit=1`)).count,
    beforeRejectedOrderCount,
    "inventory rejection leaves no active Company order",
  );
  assert.deepEqual(
    await reservationCounts(),
    beforeRejectedReservations,
    "inventory rejection leaves no reservation",
  );
  const beforeCustomerCount = (await api("/admin/customers?limit=1")).count;
  const merchant = (
    await api("/admin/b2b/orders", {
      method: "POST",
      status: 201,
      body: {
        company_id: A,
        email: "native-proof@example.test",
        shipping_phone: "+33123456789",
        region_id: fixture.region_id,
        sales_channel_id: fixture.sales_channel_id,
        items: [{ variant_id: fixture.variant_id, quantity: 1 }],
      },
    })
  ).order;
  assert.equal(
    (await api(`/admin/b2b/orders/${merchant.id}?fields=id,customer_id`)).order
      .customer_id,
    null,
  );
  assert.equal(merchant.b2b_context.origin, "admin");
  assert.equal(merchant.b2b_context.placed_by_actor_type, "user");
  assert.equal(
    (await api("/admin/customers?limit=1")).count,
    beforeCustomerCount,
  );
  const reservations = await api(
    `/admin/b2b/reservations?line_item_id=${merchant.items[0].id}`,
  );
  assert.ok(
    reservations.reservations.length > 0,
    "merchant order reserves native stock",
  );
  assert.equal(
    (await api(`/admin/reservations?line_item_id=${merchant.items[0].id}`))
      .count,
    0,
    "the native route hides Company line reservations",
  );
  const fulfilled = (
    await api(`/admin/b2b/orders/${merchant.id}/fulfillments`, {
      method: "POST",
      body: {
        items: [{ id: merchant.items[0].id, quantity: 1 }],
        shipping_option_id: fixture.shipping_option_id,
        no_notification: true,
      },
    })
  ).order;
  assert.ok(
    (await api(`/admin/b2b/orders/${merchant.id}?fields=id,*fulfillments`)).order
      .fulfillments.length > 0,
  );
  assert.equal(
    (await api(`/admin/b2b/orders/${merchant.id}/context`)).b2b_context
      .company_id,
    A,
  );
  await mkdir("artifacts/b2b-core-v2", { recursive: true });
  await writeFile(
    "artifacts/b2b-core-v2/lifecycle.json",
    JSON.stringify(
      {
        checks,
        trace,
        placed_order: placed.id,
        merchant_order: merchant.id,
        result: "passed",
      },
      null,
      2,
    ),
  );
  console.log(
    `PASS ${checks} HTTP checks: shared creator revocation, colleague checkout/replay, merchant creation without Customer, reservation and B2B-routed native fulfillment`,
  );
} finally {
  await api(`/admin/b2b/companies/${A}/buyers`, {
    method: "POST",
    status: 201,
    body: { customer_id: aliceCustomer.id },
  });
}
