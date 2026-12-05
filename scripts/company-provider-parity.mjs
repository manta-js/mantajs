import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
const base = "http://127.0.0.1:9102",
  trace = [],
  proved = [],
  cleanup = [],
  stamp = Date.now().toString(36);
let token, key, alice, error;
async function api(path, { method = "GET", body, auth = token } = {}) {
  const r = await fetch(base + path, {
    method,
    headers: {
      "content-type": "application/json",
      ...(key ? { "x-publishable-api-key": key } : {}),
      ...(auth ? { authorization: `Bearer ${auth}` } : {}),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const d = await r.json().catch(() => null);
  trace.push({ method, path, status: r.status });
  assert.ok(r.ok, `${method} ${path}: ${r.status} ${JSON.stringify(d)}`);
  return d;
}
const post = (p, b, auth) => api(p, { method: "POST", body: b, auth });
const address = {
  first_name: "Guide",
  last_name: "Provider",
  address_1: "1 Synthetic Street",
  city: "Paris",
  postal_code: "75001",
  country_code: "fr",
};
try {
  const f = await api("/demo/config", { auth: null });
  assert.equal(f.core_demo, true);
  key = f.publishable_key;
  token = (
    await post(
      "/auth/user/emailpass",
      { email: "demo-admin@example.test", password: "DemoAdmin!2026" },
      null,
    )
  ).token;
  alice = (await post("/auth/customer/emailpass", f.alice, null)).token;
  const customer = (await api("/store/customers/me", { auth: alice })).customer;
  const providers = (await api("/admin/payments/payment-providers"))
    .payment_providers;
  const paymentProvider = providers.find(
    (p) => p.id === "pp_guide-deferred_guide",
  );
  assert.ok(paymentProvider, "Start Core demo with B2B_GUIDE_PROVIDERS=true");
  const company = (
    await post("/admin/b2b/companies", {
      name: `Provider proof ${stamp}`,
      slug: `provider-${stamp}`,
      currency_code: "eur",
      billing_address: address,
    })
  ).company;
  cleanup.push(() =>
    post(`/admin/b2b/companies/${company.id}`, { status: "suspended" }),
  );
  await post(`/admin/b2b/companies/${company.id}/buyers`, {
    customer_id: customer.id,
  });
  const list = (
    await post("/admin/price-lists", {
      title: `Provider company prices ${stamp}`,
      description: "Own synthetic Company",
      type: "override",
      status: "active",
      rules: { company_id: [company.id] },
      prices: [{ variant_id: f.variant_id, currency_code: "eur", amount: 80 }],
    })
  ).price_list;
  cleanup.push(() =>
    post(`/admin/price-lists/${list.id}`, { status: "draft" }),
  );
  const region = (
    await api(`/admin/regions/${f.region_id}?fields=id,*payment_providers`)
  ).region;
  const providerIds = region.payment_providers.map((p) => p.id);
  if (!providerIds.includes(paymentProvider.id)) {
    await post(`/admin/regions/${f.region_id}`, {
      payment_providers: [...providerIds, paymentProvider.id],
    });
    cleanup.push(() =>
      post(`/admin/regions/${f.region_id}`, { payment_providers: providerIds }),
    );
  }
  const order = (
    await post("/admin/b2b/orders", {
      company_id: company.id,
      region_id: f.region_id,
      sales_channel_id: f.sales_channel_id,
      items: [{ variant_id: f.variant_id, quantity: 1 }],
    })
  ).order;
  cleanup.push(() =>
    post(`/admin/orders/${order.id}/cancel`, { no_notification: true }),
  );
  assert.equal(Number(order.items[0].unit_price), 80);
  const collection = (
    await post("/admin/payment-collections", {
      order_id: order.id,
      amount: order.total,
    })
  ).payment_collection;
  const session = await post(
    `/admin/payment-collections/${collection.id}/payment-sessions`,
    { provider_id: paymentProvider.id },
  );
  const sessions = session.payment_collection.payment_sessions;
  assert.equal(sessions[0].status, "pending_authorization");
  const authorized = await post(
    `/admin/orders/${order.id}/payment-sessions/authorize`,
    { payment_session_id: sessions[0].id },
  );
  assert.equal(authorized.is_authorized, true);
  assert.equal(
    (await api(`/admin/b2b/orders/${order.id}`)).order.b2b_context.company_id,
    company.id,
  );
  proved.push(
    "Native deferred payment authorization on Company Order succeeds from pending_authorization without changing Company attribution. Provider is synthetic, no PSP connection.",
  );
  const flat = (await api(`/admin/shipping-options/${f.shipping_option_id}`))
    .shipping_option;
  const locations = (
    await api(
      "/admin/stock-locations?fields=id,*fulfillment_providers,*fulfillment_sets.service_zones",
    )
  ).stock_locations;
  const location = locations.find((l) =>
    l.fulfillment_sets.some((s) =>
      s.service_zones.some((z) => z.id === flat.service_zone_id),
    ),
  );
  assert.ok(location);
  const shippingProvider = "guide-calculated_guide";
  if (!location.fulfillment_providers.some((p) => p.id === shippingProvider)) {
    await post(`/admin/stock-locations/${location.id}/fulfillment-providers`, {
      add: [shippingProvider],
    });
    cleanup.push(() =>
      post(`/admin/stock-locations/${location.id}/fulfillment-providers`, {
        remove: [shippingProvider],
      }),
    );
  }
  const option = (
    await post("/admin/shipping-options", {
      name: `Calculated delivery ${stamp}`,
      price_type: "calculated",
      prices: [],
      provider_id: shippingProvider,
      service_zone_id: flat.service_zone_id,
      shipping_profile_id: flat.shipping_profile_id,
      type: {
        label: "Guide calculated",
        code: `guide-${stamp}`,
        description: "Synthetic calculated delivery",
      },
      data: { id: "guide-calculated" },
      rules: [
        { attribute: "enabled_in_store", operator: "eq", value: "true" },
        { attribute: "is_return", operator: "eq", value: "false" },
      ],
    })
  ).shipping_option;
  cleanup.push(() =>
    api(`/admin/shipping-options/${option.id}`, { method: "DELETE" }),
  );
  for (const business of [false, true]) {
    const root = business ? `/store/b2b/companies/${company.id}` : "/store";
    const cart = (
      await post(
        `${root}/carts`,
        {
          region_id: f.region_id,
          sales_channel_id: f.sales_channel_id,
          ...(business
            ? {}
            : {
                email: customer.email,
                shipping_address: address,
                billing_address: address,
              }),
        },
        alice,
      )
    ).cart;
    await post(
      `${root}/carts/${cart.id}/line-items`,
      { variant_id: f.variant_id, quantity: 1 },
      alice,
    );
    const result = await post(
      `${root}/shipping-options/${option.id}/calculate`,
      { cart_id: cart.id },
      alice,
    );
    assert.equal(
      Number(result.shipping_option.calculated_price.calculated_amount),
      7,
    );
    if (business) {
      const alias = await post(
        `${root}/carts/${cart.id}/shipping-options/${option.id}/calculate`,
        {},
        alice,
      );
      assert.equal(Number(alias.shipping_option.amount), 7);
    }
    const shipped = (
      await post(
        `${root}/carts/${cart.id}/shipping-methods`,
        { option_id: option.id },
        alice,
      )
    ).cart;
    assert.equal(Number(shipped.shipping_subtotal), 7);
    assert.equal(Number(shipped.items[0].unit_price), business ? 80 : 100);
    proved.push(
      `Native calculated shipping quote7 applied to ${business ? "Company80" : "personal100"} cart with native totals.`,
    );
  }
} catch (e) {
  error = { message: e.message, stack: e.stack };
  console.error(e.stack);
  process.exitCode = 1;
} finally {
  const cleanupErrors = [];
  for (const c of cleanup.reverse())
    try {
      await c();
    } catch (e) {
      cleanupErrors.push(e.message);
    }
  await mkdir("artifacts/b2b-guide", { recursive: true });
  await writeFile(
    "artifacts/b2b-guide/providers-receipt.json",
    JSON.stringify(
      {
        result: error || cleanupErrors.length ? "failed" : "passed",
        checks: trace.length,
        trace,
        proved,
        cleanupErrors,
        ...(error ? { error } : {}),
      },
      null,
      2,
    ),
  );
  if (cleanupErrors.length) {
    console.error(cleanupErrors);
    process.exitCode = 1;
  }
}
console.log(`${trace.length} HTTP; ${proved.length} provider outcomes`);
