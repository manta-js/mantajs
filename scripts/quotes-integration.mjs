import assert from "node:assert/strict";
const base = process.env.BACKEND_URL || "http://127.0.0.1:9101";
assert.match(base, /^http:\/\/(127\.0\.0\.1|localhost):\d+$/);
let key,
  merchant,
  alice,
  checks = 0;
async function request(
  path,
  { method = "GET", body, auth = merchant, status = 200 } = {},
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
  const data = response.status === 204 ? null : await response.json();
  assert.ok(
    [status].flat().includes(response.status),
    `${method} ${path}: ${response.status} ${JSON.stringify(data).slice(0, 700)}`,
  );
  checks++;
  return data;
}
const config = await request("/demo/config", { auth: null });
key = config.publishable_key;
merchant = (
  await request("/auth/user/emailpass", {
    method: "POST",
    auth: null,
    body: { email: "demo-admin@example.test", password: "DemoAdmin!2026" },
  })
).token;
alice = (
  await request("/auth/customer/emailpass", {
    method: "POST",
    auth: null,
    body: config.alice,
  })
).token;
const bob = (
  await request("/auth/customer/emailpass", {
    method: "POST",
    auth: null,
    body: { email: "bob@example.test", password: "BobDemo!2026" },
  })
).token;
const buyer = (await request("/store/customers/me", { auth: alice })).customer;
const bobBuyer = (await request("/store/customers/me", { auth: bob })).customer;
const { A, B } = config.company_ids,
  fixture = config.proposition_demo;
const company = (cid = A, admin = false) =>
  `/${admin ? "admin" : "store"}/b2b/companies/${cid}`;
const quotes = (admin = false, cid = A) => company(cid, admin) + "/quotes";
const settingsPath = "/admin/b2b/quote-settings";
const original = (await request(settingsPath)).quote_settings;
const restoreAccess = () =>
  request(company(A, true) + "/buyers", {
    method: "POST",
    body: { customer_id: buyer.id },
    status: 201,
  });
await restoreAccess();
const createCart = async (cid = A) => {
  const cart = (
    await request(company(cid) + "/carts", {
      auth: alice,
      method: "POST",
      status: 201,
      body: {
        region_id: fixture.region_id,
        sales_channel_id: fixture.sales_channel_id,
        address_id: fixture.addresses[cid === A ? "A" : "B"].fr,
      },
    })
  ).cart;
  await request(company(cid) + `/carts/${cart.id}/line-items`, {
    auth: alice,
    method: "POST",
    body: { variant_id: fixture.variant_id, quantity: 3 },
    status: [200, 201],
  });
  await request(company(cid) + `/carts/${cart.id}/shipping-methods`, {
    auth: alice,
    method: "POST",
    body: { option_id: fixture.weight_shipping_option_id },
  });
  return (await request(company(cid) + `/carts/${cart.id}`, { auth: alice }))
    .cart;
};
const merchantInput = {
  customer_id: buyer.id,
  region_id: fixture.region_id,
  sales_channel_id: fixture.sales_channel_id,
  shipping_address_id: fixture.addresses.A.fr,
  items: [{ variant_id: fixture.variant_id, quantity: 1 }],
  shipping_option_id: fixture.weight_shipping_option_id,
};
try {
  await request(settingsPath, {
    method: "POST",
    body: { merchant_initiated: false, customer_initiated: false },
  });
  await request(quotes(true), {
    method: "POST",
    body: merchantInput,
    status: 403,
  });
  const cart = await createCart();
  await request(quotes(), {
    auth: alice,
    method: "POST",
    body: { cart_id: cart.id },
    status: 403,
  });
  await request(quotes(), {
    auth: null,
    method: "POST",
    body: { cart_id: cart.id },
    status: [401, 403],
  });
  await request(settingsPath, {
    method: "POST",
    body: { merchant_initiated: true, customer_initiated: true },
  });
  await request(quotes(false, B), {
    auth: alice,
    method: "POST",
    body: { cart_id: cart.id },
    status: [403, 404],
  });
  await request(quotes(), {
    auth: alice,
    method: "POST",
    body: { cart_id: cart.id, unit_price: 0 },
    status: 400,
  });
  await request(company(A, true) + "/buyers", {
    method: "POST",
    status: 201,
    body: { customer_id: bobBuyer.id },
  });
  try {
    await request(company(A), { auth: bob });
    await request(quotes(), {
      auth: bob,
      method: "POST",
      body: { cart_id: cart.id },
      status: 403,
    });
  } finally {
    await request(company(A, true) + "/buyers/" + bobBuyer.id, {
      method: "DELETE",
      status: 204,
    });
  }
  let q = (
    await request(quotes(), {
      auth: alice,
      method: "POST",
      body: {
        cart_id: cart.id,
        message: "Pouvez-vous préparer le réassort de trois sacs ?",
      },
      status: 201,
    })
  ).quote;
  assert.equal(q.origin, "customer");
  assert.equal(q.status, "requested");
  assert.equal(q.source_cart_id, cart.id);
  assert.equal(q.draft_order.items[0].unit_price, 80);
  assert.equal(q.draft_order.shipping_methods[0].amount, 12);
  assert.equal(q.messages[0].author_type, "customer");
  const unchanged = (
    await request(company() + `/carts/${cart.id}`, { auth: alice })
  ).cart;
  assert.equal(unchanged.completed_at, null);
  assert.equal(unchanged.items[0].quantity, 3);
  const again = (
    await request(quotes(), {
      auth: alice,
      method: "POST",
      body: { cart_id: cart.id },
    })
  ).quote;
  assert.equal(again.id, q.id);
  const detail = (admin = false, cid = A) => `${quotes(admin, cid)}/${q.id}`;
  await request(detail(), { auth: bob, status: [403, 404] });
  await request(detail(false, B), { auth: alice, status: [403, 404] });
  q = (
    await request(detail(true) + "/messages", {
      method: "POST",
      body: {
        revision: q.revision,
        text: "Je vous propose quatre sacs et un départ cette semaine.",
      },
    })
  ).quote;
  q = (
    await request(detail(true), {
      method: "POST",
      body: {
        revision: q.revision,
        items: [{ variant_id: fixture.variant_id, quantity: 4 }],
      },
    })
  ).quote;
  assert.equal(q.status, "draft");
  assert.equal(q.draft_order.shipping_methods[0].amount, 18);
  await request(detail() + "/confirm", {
    auth: alice,
    method: "POST",
    body: { revision: q.revision, payment_code: "bank_transfer" },
    status: [400, 404],
  });
  q = (
    await request(detail(true) + "/publish", {
      method: "POST",
      body: {
        revision: q.revision,
        expires_at: new Date(Date.now() + 86400000).toISOString(),
      },
    })
  ).quote;
  await request(detail() + "/messages", {
    auth: alice,
    method: "POST",
    body: { revision: q.revision - 1, text: "Ancienne révision" },
    status: 400,
  });
  q = (
    await request(detail() + "/request-change", {
      auth: alice,
      method: "POST",
      body: {
        revision: q.revision,
        message: "Finalement, trois sacs seulement.",
      },
    })
  ).quote;
  q = (
    await request(detail(true), {
      method: "POST",
      body: {
        revision: q.revision,
        items: [{ variant_id: fixture.variant_id, quantity: 3 }],
        promo_codes: [fixture.promo_code],
      },
    })
  ).quote;
  q = (
    await request(detail(true) + "/publish", {
      method: "POST",
      body: { revision: q.revision },
    })
  ).quote;
  assert.equal(q.draft_order.shipping_methods[0].amount, 12);
  assert.ok(q.draft_order.discount_total > 0);
  const messages = await request(detail() + "/messages?limit=1&offset=1", {
    auth: alice,
  });
  assert.equal(messages.count, 2);
  assert.equal(messages.messages.length, 1);
  assert.equal(messages.messages[0].author_type, "merchant");
  await request(company(A, true) + `/buyers/${buyer.id}`, {
    method: "DELETE",
    status: 204,
  });
  await request(detail(), { auth: alice, status: [403, 404] });
  await request(detail() + "/messages", {
    auth: alice,
    method: "POST",
    body: { revision: q.revision, text: "Accès révoqué" },
    status: [403, 404],
  });
  await request(company(B), { auth: alice });
  await restoreAccess();
  const bank = q.payment_options.find((m) => m.code === "bank_transfer");
  assert.ok(bank, "Demo needs company bank_transfer option");
  const confirmed = await request(detail() + "/confirm", {
    auth: alice,
    method: "POST",
    body: {
      revision: q.revision,
      payment_code: bank.code,
      payment_policy_version: q.payment_policy_version,
    },
  });
  assert.equal(confirmed.quote.status, "confirmed");
  assert.equal(confirmed.payment_schedule.totals.paid, 0);
  assert.ok(confirmed.payment_schedule.totals.remaining > 0);
  assert.equal(
    (
      await request(detail() + "/confirm", {
        auth: alice,
        method: "POST",
        body: {
          revision: q.revision,
          payment_code: bank.code,
          payment_policy_version: q.payment_policy_version,
        },
      })
    ).order.id,
    confirmed.order.id,
  );
  let exp = (
    await request(quotes(true), {
      method: "POST",
      status: 201,
      body: merchantInput,
    })
  ).quote;
  exp = (
    await request(`${quotes(true)}/${exp.id}/publish`, {
      method: "POST",
      body: {
        revision: exp.revision,
        expires_at: new Date(Date.now() + 1000).toISOString(),
      },
    })
  ).quote;
  await new Promise((resolve) => setTimeout(resolve, 1200));
  assert.equal(
    (await request(`${quotes()}/${exp.id}`, { auth: alice })).quote.expired,
    true,
  );
  await request(`${quotes()}/${exp.id}/confirm`, {
    auth: alice,
    method: "POST",
    body: {
      revision: exp.revision,
      payment_code: bank.code,
      payment_policy_version: exp.payment_policy_version,
    },
    status: 400,
  });
  let declined = (
    await request(quotes(true), {
      method: "POST",
      status: 201,
      body: merchantInput,
    })
  ).quote;
  declined = (
    await request(`${quotes(true)}/${declined.id}/publish`, {
      method: "POST",
      body: { revision: declined.revision },
    })
  ).quote;
  const closed = (
    await request(`${quotes()}/${declined.id}/reject`, {
      auth: alice,
      method: "POST",
      body: {
        revision: declined.revision,
        message: "Budget reporté au mois prochain.",
      },
    })
  ).quote;
  assert.equal(closed.status, "customer_rejected");
  await request(`${quotes()}/${closed.id}/confirm`, {
    auth: alice,
    method: "POST",
    body: { revision: closed.revision, payment_code: bank.code },
    status: 400,
  });
  let revised = (
    await request(`${quotes(true)}/${closed.id}`, {
      method: "POST",
      body: {
        revision: closed.revision,
        items: [{ variant_id: fixture.variant_id, quantity: 2 }],
      },
    })
  ).quote;
  revised = (
    await request(`${quotes(true)}/${revised.id}/publish`, {
      method: "POST",
      body: { revision: revised.revision },
    })
  ).quote;
  revised = (
    await request(`${quotes(true)}/${revised.id}/reject`, {
      method: "POST",
      body: {
        revision: revised.revision,
        message: "Les conditions de cette version ne sont plus disponibles.",
      },
    })
  ).quote;
  assert.equal(revised.status, "merchant_rejected");
  const rejectedRevision = revised.revision;
  revised = (
    await request(`${quotes(true)}/${revised.id}`, {
      method: "POST",
      body: {
        revision: revised.revision,
        items: [{ variant_id: fixture.variant_id, quantity: 3 }],
      },
    })
  ).quote;
  assert.equal(revised.status, "draft");
  assert.equal(revised.revision, rejectedRevision + 1);
  revised = (
    await request(`${quotes(true)}/${revised.id}/publish`, {
      method: "POST",
      body: { revision: revised.revision },
    })
  ).quote;
  assert.equal(revised.status, "published");
  console.log(`Quote Management: ${checks} native HTTP checks passed`);
} finally {
  await restoreAccess();
  await request(settingsPath, { method: "POST", body: original });
}
