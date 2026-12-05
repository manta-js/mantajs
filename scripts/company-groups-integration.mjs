import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
const base = process.env.BACKEND_URL || "http://127.0.0.1:9101";
assert.match(base, /^http:\/\/(127\.0\.0\.1|localhost):\d+$/);
let admin,
  alice,
  key,
  checks = 0;
const trace = [];
let group, priceList, promotion, vipGroup, vipList, vipPromotion, aliceId;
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
    `${method} ${path}: ${r.status} ${JSON.stringify(data)?.slice(0, 550)}`,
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
const { A, B } = fixture.company_ids;
const variant = fixture.variant_id || fixture.variant_ids[0];
const cp = (id) => `/store/b2b/companies/${id}`;
const catalogue = async (id) => {
  const result = await api(
    `${cp(id)}/products?region_id=${fixture.region_id}&sales_channel_id=${fixture.sales_channel_id}`,
    { auth: alice },
  );
  return result.products
    .flatMap((p) => p.variants)
    .find((v) => v.id === variant).calculated_price.calculated_amount;
};
try {
  group = (
    await api("/admin/b2b/company-groups", {
      method: "POST",
      status: 201,
      body: { name: "Retailers proof " + Date.now() },
    })
  ).company_group;
  await api(`/admin/b2b/company-groups/${group.id}/companies`, {
    method: "POST",
    body: { company_ids: [A, A] },
  });
  assert.equal(
    (await api(`/admin/b2b/company-groups/${group.id}/companies`)).count,
    1,
  );
  priceList = (
    await api("/admin/price-lists", {
      method: "POST",
      body: {
        title: "Retailers proof",
        description: "Company group isolated pricing",
        status: "active",
        type: "override",
        rules: { company_group_ids: [group.id] },
        prices: [{ variant_id: variant, currency_code: "eur", amount: 55 }],
      },
    })
  ).price_list;
  assert.equal(await catalogue(A), 55);
  assert.equal(await catalogue(B), 65);
  const publicProducts = await api(
    `/store/products?region_id=${fixture.region_id}&sales_channel_id=${fixture.sales_channel_id}&fields=*variants.calculated_price`,
    { auth: alice },
  );
  assert.equal(
    publicProducts.products
      .flatMap((p) => p.variants)
      .find((v) => v.id === variant).calculated_price.calculated_amount,
    100,
  );
  aliceId = (await api("/store/customers/me", { auth: alice })).customer.id;
  vipGroup = (
    await api("/admin/customer-groups", {
      method: "POST",
      status: 200,
      body: { name: "Personal VIP proof " + Date.now() },
    })
  ).customer_group;
  await api(`/admin/customer-groups/${vipGroup.id}/customers`, {
    method: "POST",
    body: { add: [aliceId], remove: [] },
  });
  vipList = (
    await api("/admin/price-lists", {
      method: "POST",
      body: {
        title: "Personal VIP proof",
        description: "Personal groups must not affect company purchases",
        status: "active",
        type: "override",
        rules: { "customer.groups.id": [vipGroup.id] },
        prices: [{ variant_id: variant, currency_code: "eur", amount: 40 }],
      },
    })
  ).price_list;
  const vipCatalogue = await api(
    `/store/products?region_id=${fixture.region_id}&sales_channel_id=${fixture.sales_channel_id}&fields=*variants.calculated_price`,
    { auth: alice },
  );
  assert.equal(
    vipCatalogue.products
      .flatMap((p) => p.variants)
      .find((v) => v.id === variant).calculated_price.calculated_amount,
    40,
  );
  assert.equal(await catalogue(A), 55);
  assert.equal(await catalogue(B), 65);
  vipPromotion = (
    await api("/admin/promotions", {
      method: "POST",
      body: {
        code: "PERSONALVIP" + Date.now(),
        type: "standard",
        status: "active",
        is_automatic: true,
        rules: [
          {
            attribute: "customer.groups.id",
            operator: "in",
            values: [vipGroup.id],
          },
        ],
        application_method: {
          type: "percentage",
          target_type: "items",
          allocation: "across",
          value: 15,
        },
      },
    })
  ).promotion;
  promotion = (
    await api("/admin/promotions", {
      method: "POST",
      body: {
        code: "B2BGROUP" + Date.now(),
        type: "standard",
        status: "active",
        is_automatic: true,
        rules: [
          {
            attribute: "company_group_ids",
            operator: "in",
            values: [group.id],
          },
        ],
        application_method: {
          type: "percentage",
          target_type: "items",
          allocation: "across",
          value: 10,
        },
      },
    })
  ).promotion;
  const createCart = async (company) => {
    let { cart } = await api(`${cp(company)}/carts`, {
      method: "POST",
      status: 201,
      auth: alice,
      body: {
        region_id: fixture.region_id,
        sales_channel_id: fixture.sales_channel_id,
      },
    });
    ({ cart } = await api(`${cp(company)}/carts/${cart.id}/line-items`, {
      method: "POST",
      auth: alice,
      body: { variant_id: variant, quantity: 1 },
    }));
    return cart;
  };
  const aCart = await createCart(A),
    bCart = await createCart(B);
  assert.equal(aCart.items[0].unit_price, 55);
  assert.equal(aCart.discount_total, 5.5);
  assert.equal(bCart.discount_total, 0);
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
        customer_id: aliceId,
        items: [{ variant_id: variant, quantity: 1 }],
      },
    })
  ).order;
  const initialOrder = (
    await api(`/admin/orders/${merchant.id}?fields=id,discount_total,*items`, {
      auth: admin,
    })
  ).order;
  assert.equal(initialOrder.items[0].unit_price, 55);
  assert.equal(
    initialOrder.discount_total,
    5.5,
    "merchant creation applies company automatic promotions and excludes personal VIP promotions",
  );
  await api(`/admin/b2b/company-groups/${group.id}/companies/${A}`, {
    method: "DELETE",
    status: 204,
  });
  assert.equal(await catalogue(A), 80);
  const refreshed = await api(
    `${cp(A)}/carts/${aCart.id}/line-items/${aCart.items[0].id}`,
    { method: "POST", auth: alice, body: { quantity: 2 } },
  );
  assert.equal(refreshed.cart.items[0].unit_price, 80);
  assert.equal(refreshed.cart.discount_total, 0);
  await api("/admin/order-edits", {
    method: "POST",
    body: { order_id: merchant.id },
  });
  const preview = (
    await api(`/admin/order-edits/${merchant.id}/items`, {
      method: "POST",
      body: { items: [{ variant_id: variant, quantity: 1 }] },
    })
  ).order_preview;
  assert.ok(
    preview.items.some((row) => row.unit_price === 80),
    "new order-edit items use company conditions, not personal VIP40",
  );
  await api(`/admin/order-edits/${merchant.id}/shipping-method`, {
    method: "POST",
    body: { shipping_option_id: fixture.shipping_option_id },
  });
  await api(`/admin/order-edits/${merchant.id}/request`, {
    method: "POST",
    body: { no_notification: true },
  });
  await api(`/admin/order-edits/${merchant.id}/confirm`, {
    method: "POST",
    body: {},
  });
  // Merchant can target native resources without replacing their existing non-company rules.
  await api(`/admin/b2b/price-lists/${priceList.id}/audience`, {
    method: "POST",
    body: { company_ids: [A], company_group_ids: [] },
  });
  assert.deepEqual(
    (await api(`/admin/b2b/price-lists/${priceList.id}/audience`)).company_ids,
    [A],
  );
  await api(`/admin/b2b/promotions/${promotion.id}/audience`, {
    method: "POST",
    body: { company_ids: [], company_group_ids: [group.id] },
  });
  const nativeList = await api("/admin/orders?limit=1");
  const b2bList = await api("/admin/b2b/orders?limit=1");
  assert.equal(nativeList.limit, 1);
  assert.equal(b2bList.limit, 1);
  if (b2bList.orders[0]) {
    const id = b2bList.orders[0].id;
    assert.ok(b2bList.orders[0].company?.id);
    assert.equal((await api(`/admin/orders?id[]=${id}`)).count, 0);
    assert.equal(
      (await api(`/admin/b2b/orders/${id}/context`)).b2b_context.order_id,
      id,
    );
    assert.equal((await api(`/admin/orders/${id}`)).order.id, id);
  }
  await mkdir("artifacts/b2b-core-v2", { recursive: true });
  await writeFile(
    "artifacts/b2b-core-v2/company-groups.json",
    JSON.stringify({ backend: base, checks, trace, result: "passed" }, null, 2),
  );
  console.log(
    `PASS ${checks} HTTP checks: company groups, native pricing/promotions, refresh, B2C/B2B separation and native detail`,
  );
} finally {
  if (vipPromotion)
    await api(`/admin/promotions/${vipPromotion.id}`, {
      method: "POST",
      body: { status: "inactive" },
    });
  if (vipList)
    await api(`/admin/price-lists/${vipList.id}`, {
      method: "POST",
      body: { status: "draft" },
    });
  if (vipGroup && aliceId)
    await api(`/admin/customer-groups/${vipGroup.id}/customers`, {
      method: "POST",
      body: { add: [], remove: [aliceId] },
    });
  if (vipGroup)
    await api(`/admin/customer-groups/${vipGroup.id}`, { method: "DELETE" });
  if (promotion)
    await api(`/admin/promotions/${promotion.id}`, {
      method: "POST",
      body: { status: "inactive" },
    });
  if (priceList)
    await api(`/admin/price-lists/${priceList.id}`, {
      method: "POST",
      body: { status: "draft" },
    });
  if (group)
    await api(`/admin/b2b/company-groups/${group.id}`, {
      method: "DELETE",
      status: 204,
    });
}
