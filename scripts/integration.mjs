import assert from "node:assert/strict";

const base = process.env.BACKEND_URL || "http://127.0.0.1:9101";
assert.match(base, /^http:\/\/(127\.0\.0\.1|localhost):\d+$/);
let key, token;
let checks = 0;
async function request(
  path,
  { method = "GET", body, auth = token, status = 200 } = {},
) {
  const response = await fetch(base + path, {
    method,
    headers: {
      "content-type": "application/json",
      ...(key ? { "x-publishable-api-key": key } : {}),
      ...(auth ? { authorization: `Bearer ${auth}` } : {}),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  if (path.startsWith("/store/b2b/") && response.ok)
    assert.match(response.headers.get("cache-control") || "", /no-store/);
  const payload = await response.json().catch(() => null);
  assert.ok(
    (Array.isArray(status) ? status : [status]).includes(response.status),
    `${method} ${path}: ${response.status} ${JSON.stringify(payload).slice(0, 600)}`,
  );
  checks++;
  return payload;
}
const deny = (path, options = {}) =>
  request(path, { ...options, status: [401, 403, 404] });
const config = await request("/demo/config", { auth: null });
key = config.publishable_key;
assert.ok(key && !JSON.stringify(config).includes("secret_api_key"));
const login = (type, email, password) =>
  request(`/auth/${type}/emailpass`, {
    method: "POST",
    body: { email, password },
    auth: null,
  });
token = (await login("customer", config.alice.email, config.alice.password))
  .token;
const aliceToken = token;
const merchantSetup = await login(
  "user",
  "demo-admin@example.test",
  "DemoAdmin!2026",
);
const currentCustomer = (await request("/store/customers/me")).customer;
await request(`/admin/b2b/companies/${config.company_ids.A}/buyers`, {
  method: "POST",
  auth: merchantSetup.token,
  status: 201,
  body: { customer_id: currentCustomer.id },
});
const baselinePersonal = (await request("/store/orders")).count;
const { A, B } = config.company_ids;
const variant = config.variant_id || config.variant_ids?.[0];
const products = (company) =>
  `/store/b2b/companies/${company}/products?region_id=${config.region_id}&sales_channel_id=${config.sales_channel_id}&fields=*variants.calculated_price`;
const companyPath = (company) => `/store/b2b/companies/${company}`;
const cartPath = (company, cart) => `${companyPath(company)}/carts/${cart.id}`;
const amount = (items) =>
  items.flatMap((p) => p.variants || []).find((v) => v.id === variant)
    ?.calculated_price?.calculated_amount;
assert.equal(
  amount(
    (
      await request(
        `/store/products?region_id=${config.region_id}&sales_channel_id=${config.sales_channel_id}&fields=*variants.calculated_price`,
        { auth: null },
      )
    ).products,
  ),
  100,
);
assert.equal(amount((await request(products(A))).products), 80);
assert.equal(amount((await request(products(B))).products), 65);
const companies = (await request("/store/b2b/me/companies")).companies;
assert.deepEqual(new Set(companies.map((c) => c.id)), new Set([A, B]));
await deny(products(A), { auth: null });
const address = {
  first_name: "Alice",
  last_name: "Demo",
  address_1: "1 Demo Street",
  city: "Paris",
  postal_code: "75001",
  country_code: "fr",
};
async function personal(auth, email) {
  const { cart: created } = await request("/store/carts", {
    auth,
    method: "POST",
    body: {
      region_id: config.region_id,
      sales_channel_id: config.sales_channel_id,
      email,
      shipping_address: address,
      billing_address: address,
    },
  });
  const { cart } = await request(`/store/carts/${created.id}/line-items`, {
    auth,
    method: "POST",
    body: { variant_id: variant, quantity: 1 },
  });
  assert.equal(cart.items[0].unit_price, 100);
  await request(`/store/carts/${cart.id}/shipping-methods`, {
    auth,
    method: "POST",
    body: { option_id: config.shipping_option_id },
  });
  const { payment_collection } = await request("/store/payment-collections", {
    auth,
    method: "POST",
    body: { cart_id: cart.id },
  });
  await request(
    `/store/payment-collections/${payment_collection.id}/payment-sessions`,
    {
      auth,
      method: "POST",
      body: {
        provider_id: config.default_payment_provider_id || "pp_system_default",
      },
    },
  );
  const result = await request(`/store/carts/${cart.id}/complete`, {
    auth,
    method: "POST",
    body: {},
  });
  assert.equal(result.type, "order");
  return result.order;
}
const guestOrder = await personal(null, `guest-${Date.now()}@example.test`);
const personalOrder = await personal(token, config.alice.email);
const projected = await request(
  `/store/orders?id=${personalOrder.id}&fields=*shipping_address,*billing_address,%2Bsubtotal`,
);
assert.equal(projected.orders.length, 1);
assert.equal(projected.orders[0].shipping_address.address_1, "1 Demo Street");
assert.equal(projected.orders[0].billing_address.address_1, "1 Demo Street");
assert.equal(projected.orders[0].subtotal, 100);
async function business(company, expected) {
  let { cart } = await request(`${companyPath(company)}/carts`, {
    method: "POST",
    status: 201,
    body: {
      region_id: config.region_id,
      sales_channel_id: config.sales_channel_id,
    },
  });
  ({ cart } = await request(`${cartPath(company, cart)}/line-items`, {
    method: "POST",
    body: { variant_id: variant, quantity: 1 },
  }));
  assert.equal(cart.items[0].unit_price, expected);
  return cart;
}
let a = await business(A, 80),
  b = await business(B, 65);
await deny(cartPath(B, a));
await deny(`${cartPath(B, b)}/line-items/${a.items[0].id}`, {
  method: "POST",
  body: { quantity: 3 },
});
await deny(`/store/carts/${a.id}`);
await deny(`/store/carts/${a.id.replace(/^c/, "%63")}`);
await deny(`/STORE/carts/${a.id}`);
await deny(`/store/carts/${a.id.replace(/^c/, "%63")}/line-items`, {
  method: "POST",
  body: { variant_id: variant, quantity: 1 },
});
await deny(`/store/carts/${b.id}/line-items/${b.items[0].id}`, {
  method: "POST",
  body: { quantity: 9 },
});
await deny(`/store/carts/${a.id}`, {
  method: "POST",
  body: { email: "stolen@example.test" },
});
await deny(`/store/carts/${a.id}/line-items`, {
  method: "POST",
  body: { variant_id: variant, quantity: 1 },
});
await deny("/store/payment-collections", {
  method: "POST",
  body: { cart_id: a.id },
});
await request("/store/carts", {
  method: "POST",
  body: { region_id: config.region_id, metadata: { b2b_company_id: A } },
  status: [400, 403],
});
const bob = await login("customer", "bob@example.test", "BobDemo!2026");
await deny(cartPath(A, a), { auth: bob.token });
await deny(products(A), { auth: bob.token });
async function complete(company, cart) {
  await request(`${cartPath(company, cart)}/shipping-methods`, {
    method: "POST",
    body: { option_id: config.shipping_option_id },
  });
  const payment = await request(`${cartPath(company, cart)}/payment-sessions`, {
    method: "POST",
    body: {
      provider_id: config.default_payment_provider_id || "pp_system_default",
    },
  });
  assert.ok(
    payment.payment_collection?.id,
    "Actual native payment collection is required",
  );
  await deny(
    `/store/payment-collections/${payment.payment_collection.id}/payment-sessions`,
    {
      method: "POST",
      body: {
        provider_id: config.default_payment_provider_id || "pp_system_default",
      },
    },
  );
  await deny(
    `/store/payment-collections/${payment.payment_collection.id.replace(/^p/, "%70")}/payment-sessions`,
    {
      method: "POST",
      body: {
        provider_id: config.default_payment_provider_id || "pp_system_default",
      },
    },
  );
  return (
    await request(`${cartPath(company, cart)}/complete`, {
      method: "POST",
      body: {},
    })
  ).order;
}
const orderA = await complete(A, a),
  orderB = await complete(B, b);
assert.equal(orderA.items[0].unit_price, 80);
assert.equal(orderB.items[0].unit_price, 65);
await deny(`${companyPath(B)}/orders/${orderA.id}`);
await deny(`/store/orders/${orderA.id}`);
const personalOrders = await request(
  "/store/orders?limit=1&offset=0&order=-created_at",
);
assert.equal(personalOrders.count, baselinePersonal + 1);
assert.deepEqual(
  personalOrders.orders.map((o) => o.id),
  [personalOrder.id],
);
for (const path of ["/store/orders/", "/STORE/orders"]) {
  const listing = await request(path);
  assert.ok(
    !listing.orders.some((o) => [orderA.id, orderB.id].includes(o.id)),
    `Personal list leaked business orders through ${path}`,
  );
}
await deny(`/store/orders/${orderA.id.replace(/^o/, "%6f")}`);
const nextPage = await request(
  `/store/orders?limit=1&offset=${baselinePersonal + 1}`,
);
assert.equal(nextPage.count, baselinePersonal + 1);
assert.equal(nextPage.orders.length, 0);
await deny(`/store/orders/${orderB.id}`);
assert.ok(
  !(await request(`${companyPath(A)}/orders`)).orders.some(
    (o) => o.id === orderB.id,
  ),
);
assert.equal(
  (await request(`${companyPath(B)}/orders/${orderB.id}`)).order.id,
  orderB.id,
);
a = await business(A, 80);
const merchant = await login(
  "user",
  "demo-admin@example.test",
  "DemoAdmin!2026",
);
const customer = (await request("/store/customers/me")).customer;
await request(`/admin/b2b/companies/${A}/buyers/${customer.id}`, {
  method: "DELETE",
  auth: merchant.token,
  status: 204,
});
token = aliceToken;
for (const path of [
  products(A),
  cartPath(A, a),
  `${companyPath(A)}/orders`,
  `${companyPath(A)}/orders/${orderA.id}`,
])
  await deny(path);
await deny(`${cartPath(A, a)}/complete`, { method: "POST", body: {} });
assert.equal(amount((await request(products(B))).products), 65);
assert.equal(
  (await request(`${companyPath(B)}/orders/${orderB.id}`)).order.id,
  orderB.id,
);
assert.equal(
  (await request(`/store/orders/${personalOrder.id}`)).order.id,
  personalOrder.id,
);
assert.equal((await request("/store/b2b/me/companies")).companies.length, 1);
console.log(
  `PASS ${checks} real HTTP responses: guest/personal, A/B pricing and native checkout, ownership, bypass, revocation. Guest order ${guestOrder.id}`,
);
