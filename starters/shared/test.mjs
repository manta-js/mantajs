import assert from "node:assert/strict";
import fs from "node:fs/promises";
const base = process.env.BACKEND_URL || "http://127.0.0.1:9201";
assert.match(base, /^http:\/\/(localhost|127\.0\.0\.1):\d+$/);
let key;
let calls = 0;
const results = [];
async function api(p, { auth, method = "GET", body, status } = {}) {
  const r = await fetch(base + p, {
    method,
    headers: {
      "content-type": "application/json",
      ...(key ? { "x-publishable-api-key": key } : {}),
      ...(auth ? { authorization: "Bearer " + auth } : {}),
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  const d = await r.json().catch(() => null);
  calls++;
  results.push({ method, path: p, status: r.status });
  assert.ok(
    status ? [status].flat().includes(r.status) : r.ok,
    `${method} ${p}: ${r.status} ${JSON.stringify(d)}`,
  );
  return d;
}
const f = await api("/demo/config");
const profile = f.starter;
assert.ok(profile);
key = f.publishable_key;
const login = async (email, password) =>
  (
    await api("/auth/customer/emailpass", {
      method: "POST",
      body: { email, password },
    })
  ).token;
const alice = await login("alice@example.test", "AliceDemo!2026"),
  bob = await login("bob@example.test", "BobDemo!2026"),
  colleague = await login("colleague@example.test", "ColleagueDemo!2026");
const admin = (
  await api("/auth/user/emailpass", {
    method: "POST",
    body: { email: "demo-admin@example.test", password: "DemoAdmin!2026" },
  })
).token;
const root = (cid) => "/store/b2b/companies/" + cid;
const a = f.company_ids.A,
  b = f.company_ids.B;
const ctx = await api("/store/starter/context", { auth: alice });
assert.equal(
  ctx.mode,
  profile.automatic ? a : profile.private ? "choose" : "personal",
);
assert.equal(ctx.companies.length, profile.automatic ? 1 : 2);
await api(root(a) + "/products", { status: [401, 403] });
await api(root(a) + "/products", { auth: bob, status: 403 });
await api("/store/products", { status: profile.private ? 403 : 200 });
await api("/store/carts", {
  auth: alice,
  method: "POST",
  body: { region_id: f.region_id },
  ...(profile.private || profile.automatic ? { status: 403 } : {}),
});
if (profile.mixed)
  await api("/store/products?sales_channel_id=" + f.professional_channel_id, {
    auth: alice,
    status: 403,
  });
const tested = [];
async function cartFor(prefix, auth, quantity = 1, expectedPrice = 100) {
  let cart = (
    await api(prefix + "/carts", {
      auth,
      method: "POST",
      body: {
        email: "orders@example.test",
        shipping_address: { phone: "+33123456789" },
      },
    })
  ).cart;
  cart = (
    await api(`${prefix}/carts/${cart.id}/line-items`, {
      auth,
      method: "POST",
      body: { variant_id: f.variant_id, quantity },
    })
  ).cart;
  assert.equal(Number(cart.items[0].unit_price), expectedPrice);
  return cart;
}
async function complete(prefix, auth, cart) {
  if (prefix === "/store")
    cart = (
      await api(`${prefix}/carts/${cart.id}`, {
        auth,
        method: "POST",
        body: {
          email: "guest@example.test",
          shipping_address: {
            first_name: "Guest",
            last_name: "Demo",
            address_1: "1 rue Exemple",
            city: "Paris",
            postal_code: "75001",
            country_code: "fr",
            phone: "+33123456789",
          },
          billing_address: {
            first_name: "Guest",
            last_name: "Demo",
            address_1: "1 rue Exemple",
            city: "Paris",
            postal_code: "75001",
            country_code: "fr",
          },
        },
      })
    ).cart;
  cart = (
    await api(`${prefix}/carts/${cart.id}/shipping-methods`, {
      auth,
      method: "POST",
      body: { option_id: f.shipping_option_id },
    })
  ).cart;
  if (prefix === "/store") {
    const pc = await api("/store/payment-collections", {
      auth,
      method: "POST",
      body: { cart_id: cart.id },
    });
    await api(
      `/store/payment-collections/${pc.payment_collection.id}/payment-sessions`,
      { auth, method: "POST", body: { provider_id: "pp_system_default" } },
    );
  } else
    await api(`${prefix}/carts/${cart.id}/payment-sessions`, {
      auth,
      method: "POST",
      body: { provider_id: "pp_system_default" },
    });
  const done = await api(`${prefix}/carts/${cart.id}/complete`, {
    auth,
    method: "POST",
    body: {},
  });
  assert.ok(done.order, JSON.stringify(done));
  assert.equal(
    Number(done.order.items[0].unit_price),
    Number(cart.items[0].unit_price),
  );
  return done.order;
}
for (const cid of profile.automatic ? [a] : [a, b]) {
  const pro =
    profile.professional && (profile.id !== "complete-commerce" || cid === b);
  const amount = pro ? 80 : 100;
  const products = (await api(root(cid) + "/products", { auth: alice }))
    .products;
  const v = products
    .flatMap((p) => p.variants)
    .find((v) => v.id === f.variant_id);
  assert.equal(Number(v.calculated_price.calculated_amount), amount);
  if (profile.mixed) {
    const ids = products.map((p) => p.id);
    assert.equal(ids.includes(f.extra_products[0].id), !pro);
    assert.equal(ids.includes(f.extra_products[1].id), !!pro);
  }
  let cart = await cartFor(root(cid), alice, 1, amount);
  const adjustments = cart.items.flatMap((i) => i.adjustments || []);
  assert.equal(
    adjustments.some((a) => a.code === "AUTO-PRO"),
    !!pro,
  );
  if (pro) {
    const ref = await api("/store/starter/reference-prices?company_id=" + cid, {
      auth: alice,
    });
    assert.equal(
      Number(ref.prices.find((p) => p.variant_id === f.variant_id).amount),
      100,
    );
    await api(root(cid) + `/carts/${cart.id}/line-items`, {
      auth: alice,
      method: "POST",
      body: { variant_id: f.extra_products[1].variant_id, quantity: 1 },
      status: 403,
    });
  }
  await api("/store/carts/" + cart.id, { auth: alice, status: 403 });
  const wrong = cid === a ? b : a;
  await api(root(wrong) + "/carts/" + cart.id, { auth: alice, status: 403 });
  cart = (
    await api(root(cid) + `/carts/${cart.id}/promotions`, {
      auth: alice,
      method: "POST",
      body: { promo_codes: ["COMPANY10", "PERSONAL5"] },
    })
  ).cart;
  assert.equal(
    cart.items
      .flatMap((i) => i.adjustments || [])
      .some((a) => a.code === "PERSONAL5"),
    false,
  );
  assert.equal(
    cart.items
      .flatMap((i) => i.adjustments || [])
      .some((a) => a.code === "COMPANY10"),
    true,
  );
  if (cid === a) {
    await api(root(cid) + "/carts/" + cart.id, { auth: colleague });
  }
  const order = await complete(root(cid), cid === a ? colleague : alice, cart);
  const history = await api(root(cid) + "/orders", { auth: alice });
  assert.ok(history.orders.some((o) => o.id === order.id));
  await api("/store/orders/" + order.id, { auth: alice, status: 403 });
  await api(root(cid) + "/orders/" + order.id, { auth: bob, status: 403 });
  tested.push({ company: cid, price: amount, order: order.id });
}
if (!profile.private) {
  for (const auth of [undefined, bob]) {
    const cart = await cartFor("/store", auth, 1, 100);
    await complete("/store", auth, cart);
  }
}
if (profile.automatic) {
  const cart = await cartFor(root(a), alice, 10, 70);
  assert.equal(Number(cart.items[0].quantity), 10);
}
if(profile.automatic){const negotiated=(await api('/admin/b2b/draft-orders',{auth:admin,method:'POST',body:{company_id:b,region_id:f.region_id,sales_channel_id:f.professional_channel_id,email:'contract@example.test',shipping_phone:'+33123456789',items:[{variant_id:f.variant_id,quantity:1}]}})).draft_order;assert.equal(Number(negotiated.items[0].unit_price),65);}
if(profile.private)await api('/STORE/PRODUCTS',{status:[403,404]});
// Drafts retain the same Company attribution and explicit contact requirements.
let draft = (
  await api("/admin/b2b/draft-orders", {
    auth: admin,
    method: "POST",
    body: {
      company_id: a,
      region_id: f.region_id,
      sales_channel_id: ctx.companies.find((c) => c.id === a).sales_channel_id,
      customer_id: f.customer_ids.alice,
      items: [{ variant_id: f.variant_id, quantity: 1 }],
    },
  })
).draft_order;
assert.ok(draft?.id);
// The native Admin route does not serve Company drafts.
await api("/admin/draft-orders/" + draft.id + "/convert-to-order", {
  auth: admin,
  method: "POST",
  body: {},
  status: 404,
});
// The B2B route refuses to convert it without the transaction contact.
await api("/admin/b2b/draft-orders/" + draft.id + "/convert-to-order", {
  auth: admin,
  method: "POST",
  body: {},
  status: 400,
});
draft = (
  await api("/admin/b2b/draft-orders/" + draft.id, {
    auth: admin,
    method: "POST",
    body: {
      email: "merchant-order@example.test",
      shipping_phone: "+33123456789",
    },
  })
).draft_order;
await api("/admin/b2b/draft-orders/" + draft.id + "/convert-to-order", {
  auth: admin,
  method: "POST",
  body: {},
});
// Current membership, not a stale bearer token, governs shared resources.
await api(`/admin/b2b/companies/${a}/buyers/${f.customer_ids.colleague}`, {
  auth: admin,
  method: "DELETE",
  status: 204,
});
try {
  await api(root(a) + "/orders", { auth: colleague, status: 403 });
  if (profile.professional && profile.id !== "complete-commerce")
    await api("/store/starter/reference-prices?company_id=" + a, {
      auth: colleague,
      status: 403,
    });
} finally {
  await api(`/admin/b2b/companies/${a}/buyers`, {
    auth: admin,
    method: "POST",
    body: { customer_id: f.customer_ids.colleague },
  });
}
// Self registration cannot grant professional conditions or another identity.
const registration = {
  name: "Atelier nouvellement inscrit",
  currency_code: "eur",
  billing_address: {
    address_1: "7 rue Exemple",
    city: "Paris",
    postal_code: "75002",
    country_code: "fr",
    phone: "+33123456789",
  },
};
await api("/store/b2b/me/companies", {
  method: "POST",
  body: registration,
  status: [401, 403],
});
if (profile.self_registration) {
  await api("/store/b2b/me/companies", {
    auth: bob,
    method: "POST",
    body: { ...registration, company_group_ids: [f.professional_group_id] },
    status: 400,
  });
  const c = (
    await api("/store/b2b/me/companies", {
      auth: bob,
      method: "POST",
      body: registration,
    })
  ).company;
  await api(root(c.id), { auth: bob });
  await api(root(c.id), { auth: alice, status: 403 });
  const registered = await api("/store/starter/context", { auth: bob });
  assert.equal(
    registered.companies.find((x) => x.id === c.id).professional,
    false,
  );
} else
  await api("/store/b2b/me/companies", {
    auth: bob,
    method: "POST",
    body: registration,
    status: 403,
  });
const receipt = {
  starter: profile.id,
  result: "passed",
  http_checks: calls,
  tested,
  results,
};
if (process.env.STARTER_RECEIPT)
  await fs.writeFile(
    process.env.STARTER_RECEIPT,
    JSON.stringify(receipt, null, 2),
  );
console.log(`PASS ${profile.id}: ${calls} HTTP assertions`);
