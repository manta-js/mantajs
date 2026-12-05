import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
const base = process.env.BACKEND_URL || "http://127.0.0.1:9102";
assert.match(base, /^http:\/\/(127\.0\.0\.1|localhost):\d+$/);
let key,
  user,
  customer,
  calls = 0;
async function api(
  path,
  body,
  { admin = false, status = 200, method = body ? "POST" : "GET" } = {},
) {
  const response = await fetch(base + path, {
    method,
    headers: {
      "content-type": "application/json",
      ...(key ? { "x-publishable-api-key": key } : {}),
      ...((admin ? user : customer)
        ? { authorization: `Bearer ${admin ? user : customer}` }
        : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const data = await response.json().catch(() => ({}));
  calls++;
  assert.equal(
    response.status,
    status,
    `${method} ${path}: ${JSON.stringify(data)}`,
  );
  return data;
}
const config = await api("/demo/config");
assert.equal(config.core_demo, true);
key = config.publishable_key;
customer = (await api("/auth/customer/emailpass", config.alice)).token;
user = (
  await api("/auth/user/emailpass", {
    email: "demo-admin@example.test",
    password: "DemoAdmin!2026",
  })
).token;
const alice = (await api("/store/customers/me")).customer;
const stamp = Date.now();
const billing = {
  label: "Billing",
  address_1: "12 Contact Test Street",
  city: "Paris",
  postal_code: "75002",
  country_code: "fr",
};
for (const removed of [{ email: "company@example.test" }, { phone: "+33123" }])
  await api(
    "/admin/b2b/companies",
    {
      name: "Rejected",
      slug: `rejected-${stamp}`,
      billing_address: billing,
      ...removed,
    },
    { admin: true, status: 400 },
  );
const { company } = await api(
  "/admin/b2b/companies",
  {
    name: `Contact proof ${stamp}`,
    slug: `contact-proof-${stamp}`,
    currency_code: "eur",
    billing_address: billing,
  },
  { admin: true, status: 201 },
);
assert.ok(!("email" in company) && !("phone" in company));
await api(
  `/admin/b2b/companies/${company.id}/buyers`,
  { customer_id: alice.id },
  { admin: true, status: 201 },
);
const { address } = await api(
  `/admin/b2b/companies/${company.id}/addresses`,
  { ...billing, kind: "shipping", label: "Receiving site" },
  { admin: true, status: 201 },
);
const root = `/store/b2b/companies/${company.id}`;
let { cart } = await api(
  root + "/carts",
  {
    region_id: config.region_id,
    sales_channel_id: config.sales_channel_id,
    address_id: address.id,
  },
  { status: 201 },
);
assert.ok(!cart.email, "No implicit Customer email");
await api(`${root}/carts/${cart.id}/complete`, {}, { status: 400 });
({ cart } = await api(`${root}/carts/${cart.id}`, {
  email: "purchasing@example.test",
}));
assert.equal(cart.email, "purchasing@example.test");
assert.equal(cart.customer_id, alice.id);
await api(`${root}/carts/${cart.id}/complete`, {}, { status: 400 });
await api(
  `${root}/carts/${cart.id}`,
  { shipping_address: { phone: "   " } },
  { status: 400 },
);
({ cart } = await api(`${root}/carts/${cart.id}`, {
  shipping_address: {
    phone: "+33 1 00 00 00 42",
    address_1: "99 One-time delivery street",
  },
}));
assert.equal(cart.email, "purchasing@example.test");
assert.equal(cart.shipping_address.phone, "+33 1 00 00 00 42");
let shared = (await api(`${root}/addresses/${address.id}`)).address;
assert.ok(!shared.phone);
assert.equal(shared.address_1, billing.address_1);
// A colleague taking over the native Customer association must keep the chosen order email.
const aliceToken = customer;
customer = (
  await api("/auth/customer/emailpass", {
    email: "bob@example.test",
    password: "BobDemo!2026",
  })
).token;
const bob = (await api("/store/customers/me")).customer;
await api(
  `/admin/b2b/companies/${company.id}/buyers`,
  { customer_id: bob.id },
  { admin: true, status: 201 },
);
({ cart } = await api(`${root}/carts/${cart.id}/customer`, {}));
assert.equal(cart.customer_id, bob.id);
assert.equal(cart.email, "purchasing@example.test");
customer = aliceToken;
// Customer identity stays separate even when the order email changes.
assert.equal((await api("/store/customers/me")).customer.email, alice.email);
({ cart } = await api(`${root}/carts/${cart.id}/line-items`, {
  variant_id: config.variant_id,
  quantity: 1,
}));
const shipping = (await api(`${root}/carts/${cart.id}/shipping-options`))
  .shipping_options;
assert.ok(shipping.length);
await api(`${root}/carts/${cart.id}/shipping-methods`, {
  option_id: shipping[0].id,
});
await api(`${root}/carts/${cart.id}/payment-sessions`, {
  provider_id: "pp_system_default",
});
const { order } = await api(`${root}/carts/${cart.id}/complete`, {});
assert.equal(order.email, "purchasing@example.test");
assert.equal(order.shipping_address.phone, "+33 1 00 00 00 42");
assert.equal(order.shipping_address.address_1, "99 One-time delivery street");
const attributed = await api(
  `/admin/b2b/orders/${order.id}/context`,
  undefined,
  { admin: true },
);
// Context endpoint response is recorded independently below if available.
assert.equal(
  attributed.b2b_context?.snapshot?.contact_email ??
    attributed.context?.snapshot?.contact_email,
  "purchasing@example.test",
);
// Saving the shared address is explicit and does not rewrite the placed order.
await api(`${root}/addresses/${address.id}`, { phone: "+33 1 00 00 00 99" });
shared = (await api(`${root}/addresses/${address.id}`)).address;
assert.equal(shared.phone, "+33 1 00 00 00 99");
const frozen = (await api(`${root}/orders/${order.id}`)).order;
assert.equal(frozen.shipping_address.phone, "+33 1 00 00 00 42");
const draftShipping = (
  await api(
    `/admin/b2b/companies/${company.id}/addresses`,
    { ...billing, kind: "shipping", label: "Draft site without phone" },
    { admin: true, status: 201 },
  )
).address;
const { draft_order } = await api(
  "/admin/b2b/draft-orders",
  {
    company_id: company.id,
    region_id: config.region_id,
    sales_channel_id: config.sales_channel_id,
    shipping_address_id: draftShipping.id,
    customer_id: alice.id,
    items: [{ variant_id: config.variant_id, quantity: 1 }],
  },
  { admin: true, status: 201 },
);
assert.ok(
  !draft_order.email,
  "Selecting a draft Customer does not implicitly choose the order email",
);
await api(
  `/admin/draft-orders/${draft_order.id}/convert-to-order`,
  {},
  { admin: true, status: 400 },
);
await api(
  `/admin/b2b/draft-orders/${draft_order.id}/convert-to-order`,
  {},
  { admin: true, status: 400 },
);
await api(
  `/admin/b2b/draft-orders/${draft_order.id}`,
  { email: "merchant-order@example.test" },
  { admin: true },
);
for (const prefix of ["/admin/b2b/draft-orders", "/admin/draft-orders"]) {
  await api(
    `${prefix}/${draft_order.id}/convert-to-order`,
    {},
    { admin: true, status: 400 },
  );
}
const draftUpdate = await api(
  `/admin/b2b/draft-orders/${draft_order.id}`,
  { email: "merchant-order@example.test", shipping_phone: "+33123456789" },
  { admin: true },
);
assert.equal(draftUpdate.draft_order.email, "merchant-order@example.test");
await api(
  `/admin/b2b/companies/${company.id}`,
  { status: "suspended" },
  { admin: true },
);
for (const prefix of ["/admin/b2b/draft-orders", "/admin/draft-orders"]) {
  await api(
    `${prefix}/${draft_order.id}/convert-to-order`,
    {},
    { admin: true, status: 400 },
  );
}
await api(
  `/admin/b2b/companies/${company.id}`,
  { status: "active" },
  { admin: true },
);
const converted = await api(
  `/admin/b2b/draft-orders/${draft_order.id}/convert-to-order`,
  {},
  { admin: true },
);
assert.equal(converted.order.email, "merchant-order@example.test");
assert.equal(converted.order.shipping_address.phone, "+33123456789");
const adminOrderInput = {
  company_id: company.id,
  region_id: config.region_id,
  sales_channel_id: config.sales_channel_id,
  shipping_address_id: address.id,
  items: [{ variant_id: config.variant_id, quantity: 1 }],
};
await api("/admin/b2b/orders", adminOrderInput, { admin: true, status: 400 });
const placedByMerchant = await api(
  "/admin/b2b/orders",
  { ...adminOrderInput, email: "merchant-direct@example.test" },
  { admin: true, status: 201 },
);
const nativeMerchantOrder = await api(
  `/admin/orders/${placedByMerchant.order.id}?fields=id,email`,
  undefined,
  { admin: true },
);
assert.equal(nativeMerchantOrder.order.email, "merchant-direct@example.test");
assert.equal(
  placedByMerchant.order.b2b_context.snapshot.contact_email,
  "merchant-direct@example.test",
);
const nativeRouteDraft = await api(
  "/admin/b2b/draft-orders",
  {
    ...adminOrderInput,
    email: "native-conversion@example.test",
    shipping_phone: "+33123456789",
  },
  { admin: true, status: 201 },
);
const nativeConversion = await api(
  `/admin/draft-orders/${nativeRouteDraft.draft_order.id}/convert-to-order`,
  {},
  { admin: true },
);
assert.equal(nativeConversion.order.email, "native-conversion@example.test");
await writeFile(
  "artifacts/b2b-core-v2/contact-receipt.json",
  JSON.stringify(
    {
      result: "passed",
      http_checks: calls,
      company_id: company.id,
      order_id: order.id,
      draft_id: draft_order.id,
      verified: [
        "removed company fields",
        "explicit checkout email",
        "required receiving phone",
        "transaction-only delivery changes",
        "explicit shared address save",
        "native order contact and immutable delivery copy",
        "draft accepts explicit contact and rejects conversion without it",
      ],
    },
    null,
    2,
  ),
);
console.log(`PASS ${calls} HTTP contact checks`);
