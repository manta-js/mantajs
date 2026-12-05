import assert from "node:assert/strict";
import fs from "node:fs/promises";
const base = process.env.BACKEND_URL || "http://127.0.0.1:9204";
let key;
let calls = 0;
async function api(p, { auth, method = "GET", body, status } = {}) {
  const r = await fetch(base + p, {
    method,
    headers: {
      "content-type": "application/json",
      ...(key ? { "x-publishable-api-key": key } : {}),
      ...(auth ? { authorization: "Bearer " + auth } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const d = await r.json().catch(() => null);
  calls++;
  assert.ok(
    status ? [status].flat().includes(r.status) : r.ok,
    `${method} ${p}: ${r.status} ${JSON.stringify(d)}`,
  );
  return d;
}
const f = await api("/demo/config");
key = f.publishable_key;
const a = f.company_ids.A;
const token = async (type, email, password) =>
  (
    await api("/auth/" + type + "/emailpass", {
      method: "POST",
      body: { email, password },
    })
  ).token;
const alice = await token("customer", "alice@example.test", "AliceDemo!2026"),
  colleague = await token(
    "customer",
    "colleague@example.test",
    "ColleagueDemo!2026",
  ),
  bob = await token("customer", "bob@example.test", "BobDemo!2026"),
  admin = await token("user", "demo-admin@example.test", "DemoAdmin!2026");
await api("/admin/b2b/payment-catalog", {
  auth: admin,
  method: "POST",
  body: {
    methods: [
      {
        code: "manual",
        label: "Manual demo",
        kind: "immediate",
        provider_id: "pp_system_default",
        default_enabled: true,
      },
    ],
  },
});
await api("/admin/b2b/quote-settings", {
  auth: admin,
  method: "POST",
  body: { merchant_initiated: true, customer_initiated: true },
});
const prefix = "/store/b2b/companies/" + a,
  merchant = "/admin/b2b/companies/" + a;
let cart = (
  await api(prefix + "/carts", {
    auth: alice,
    method: "POST",
    body: { email: "procurement@example.test" },
  })
).cart;
cart = (
  await api(prefix + "/carts/" + cart.id + "/line-items", {
    auth: alice,
    method: "POST",
    body: { variant_id: f.variant_id, quantity: 2 },
  })
).cart;
await api(prefix + "/carts/" + cart.id + "/shipping-methods", {
  auth: alice,
  method: "POST",
  body: { option_id: f.shipping_option_id },
});
let q = (
  await api(prefix + "/quotes", {
    auth: colleague,
    method: "POST",
    body: {
      cart_id: cart.id,
      message: "Commande préparée par Alice, demandée par son collègue",
    },
  })
).quote;
assert.ok(q?.id);
assert.equal(q.status, "requested");
assert.equal(q.draft_order.email, "procurement@example.test");
await api(prefix + "/quotes/" + q.id, { auth: bob, status: 403 });
await api("/admin/draft-orders/" + q.draft_order_id + "/convert-to-order", {
  auth: admin,
  method: "POST",
  body: {},
  status: 403,
});
await api("/admin/b2b/draft-orders/" + q.draft_order_id + "/convert-to-order", {
  auth: admin,
  method: "POST",
  body: {},
  status: 403,
});
await api(merchant + "/buyers/" + f.customer_ids.colleague, {
  auth: admin,
  method: "DELETE",
  status: 204,
});
await api(prefix + "/quotes/" + q.id, { auth: colleague, status: 403 });
try {
  q = (
    await api(merchant + "/quotes/" + q.id, {
      auth: admin,
      method: "POST",
      body: {
        revision: q.revision,
        items: [{ variant_id: f.variant_id, quantity: 2, unit_price: 76 }],
      },
    })
  ).quote;
  q = (
    await api(merchant + "/quotes/" + q.id + "/publish", {
      auth: admin,
      method: "POST",
      body: { revision: q.revision },
    })
  ).quote;
  await api(prefix + "/quotes/" + q.id + "/confirm", {
    auth: alice,
    method: "POST",
    body: { revision: q.revision - 1, payment_code: "manual" },
    status: [400, 409],
  });
  const confirmed = await api(prefix + "/quotes/" + q.id + "/confirm", {
    auth: alice,
    method: "POST",
    body: { revision: q.revision, payment_code: "manual" },
  });
  assert.ok(confirmed.order?.id || confirmed.quote?.order_id);
  assert.equal(Number(confirmed.order.items[0].unit_price), 76);
  const attribution = (
    await api("/admin/b2b/orders/" + confirmed.order.id + "/context", {
      auth: admin,
    })
  ).b2b_context;
  assert.equal(attribution.customer_id, f.customer_ids.colleague);
  assert.equal(attribution.placed_by_actor_id, f.customer_ids.alice);
  assert.equal(attribution.snapshot.contact_email, "procurement@example.test");
} finally {
  await api(merchant + "/buyers", {
    auth: admin,
    method: "POST",
    body: { customer_id: f.customer_ids.colleague },
  });
}
const address = (
  await api(prefix + "/addresses", { auth: alice })
).addresses.find((x) => x.kind === "shipping");
const secondAddress = (
  await api(merchant + "/addresses", {
    auth: admin,
    method: "POST",
    body: {
      kind: "shipping",
      label: "Lyon reception",
      address_1: "8 rue Exemple",
      city: "Lyon",
      postal_code: "69001",
      country_code: "fr",
      phone: "+33412345678",
    },
  })
).address;
let merchantQuote = (
  await api(merchant + "/quotes", {
    auth: admin,
    method: "POST",
    body: {
      customer_id: f.customer_ids.alice,
      email: "merchant-quote@example.test",
      region_id: f.region_id,
      sales_channel_id: f.professional_channel_id,
      shipping_address_id: secondAddress.id,
      shipping_option_id: f.shipping_option_id,
      items: [{ variant_id: f.variant_id, quantity: 1, unit_price: 73 }],
    },
  })
).quote;
merchantQuote = (
  await api(merchant + "/quotes/" + merchantQuote.id, {
    auth: admin,
    method: "POST",
    body: { revision: merchantQuote.revision, shipping_phone: "+33499999999" },
  })
).quote;
assert.equal(merchantQuote.draft_order.shipping_address.city, "Lyon");
assert.equal(merchantQuote.draft_order.shipping_address.phone, "+33499999999");
merchantQuote = (
  await api(merchant + "/quotes/" + merchantQuote.id + "/publish", {
    auth: admin,
    method: "POST",
    body: { revision: merchantQuote.revision },
  })
).quote;
await api(prefix + "/quotes/" + merchantQuote.id + "/request-change", {
  auth: colleague,
  method: "POST",
  body: {
    revision: merchantQuote.revision,
    message: "Merci de revoir la quantité",
  },
});
console.log("PASS bilateral shared-company quote paths:", calls);
await fs.writeFile(
  process.env.QUOTE_RECEIPT || "artifacts/starters/quotes-proof.json",
  JSON.stringify({ result: "passed", http_checks: calls }, null, 2),
);
