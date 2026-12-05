import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
const base = process.env.BACKEND_URL || "http://127.0.0.1:9102";
assert.match(base, /^http:\/\/(127\.0\.0\.1|localhost):\d+$/);
let admin,
  alice,
  key,
  calls = 0;
const trace = [],
  proved = [],
  cleanup = [],
  stamp = Date.now().toString(36);
let failure;
async function api(path, { method = "GET", body, auth = admin, status } = {}) {
  const r = await fetch(base + path, {
    method,
    headers: {
      "content-type": "application/json",
      ...(auth ? { authorization: `Bearer ${auth}` } : {}),
      ...(key ? { "x-publishable-api-key": key } : {}),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const data = await r.json().catch(() => null);
  calls++;
  trace.push({ method, path, status: r.status });
  assert.ok(
    status ? [status].flat().includes(r.status) : r.ok,
    `${method} ${path}: ${r.status} ${JSON.stringify(data)?.slice(0, 800)}`,
  );
  return data;
}
const addr = {
  first_name: "Guide",
  last_name: "Commerce",
  address_1: "4 Synthetic Avenue",
  city: "Paris",
  postal_code: "75001",
  country_code: "fr",
};
try {
  const f = await api("/demo/config", { auth: null });
  assert.equal(f.core_demo, true);
  key = f.publishable_key;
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
      body: f.alice,
    })
  ).token;
  const customer = (await api("/store/customers/me", { auth: alice })).customer;
  const source = (
    await api(`/admin/products/${f.product_id}?fields=id,shipping_profile_id`)
  ).product;
  const product = (
    await api("/admin/products", {
      method: "POST",
      body: {
        title: `Guide commerce ${stamp}`,
        handle: `guide-commerce-${stamp}`,
        status: "published",
        shipping_profile_id: source.shipping_profile_id,
        sales_channels: [{ id: f.sales_channel_id }],
        options: [{ title: "Size", values: ["One"] }],
        variants: [
          {
            title: "One",
            options: { Size: "One" },
            manage_inventory: false,
            prices: [{ currency_code: "eur", amount: 100 }],
          },
        ],
      },
    })
  ).product;
  cleanup.push(() =>
    api(`/admin/products/${product.id}`, {
      method: "POST",
      body: { status: "draft" },
    }),
  );
  const variant = product.variants[0].id;
  const company = (
    await api("/admin/b2b/companies", {
      method: "POST",
      body: {
        name: `Guide commerce ${stamp}`,
        slug: `guide-commerce-${stamp}`,
        currency_code: "eur",
        billing_address: addr,
      },
    })
  ).company;
  cleanup.push(() =>
    api(`/admin/b2b/companies/${company.id}`, {
      method: "POST",
      body: { status: "suspended" },
    }),
  );
  await api(`/admin/b2b/companies/${company.id}/buyers`, {
    method: "POST",
    body: { customer_id: customer.id },
  });
  const cp = `/store/b2b/companies/${company.id}`;
  for (const [kind, amount] of [
    ["b2c", 90],
    ["b2b", 80],
  ]) {
    const list = (
      await api("/admin/price-lists", {
        method: "POST",
        body: {
          title: `Guide ${kind} ${stamp}`,
          description: "Context proof",
          status: "active",
          type: "override",
          rules: { commerce_type: [kind] },
          prices: [{ variant_id: variant, currency_code: "eur", amount }],
        },
      })
    ).price_list;
    cleanup.push(() =>
      api(`/admin/price-lists/${list.id}`, {
        method: "POST",
        body: { status: "draft" },
      }),
    );
    await api(`/admin/b2b/price-lists/${list.id}/audience`, {
      method: "POST",
      body: { commerce_types: [kind] },
    });
    assert.deepEqual(
      (await api(`/admin/b2b/price-lists/${list.id}/audience`)).commerce_types,
      [kind],
    );
  }
  const personalCatalog = (
    await api(
      `/store/products?id[]=${product.id}&region_id=${f.region_id}&fields=*variants.calculated_price`,
      { auth: alice },
    )
  ).products[0];
  assert.equal(
    Number(personalCatalog.variants[0].calculated_price.calculated_amount),
    90,
  );
  const businessCatalog = (
    await api(
      `${cp}/products?id[]=${product.id}&region_id=${f.region_id}&fields=*variants.calculated_price`,
      { auth: alice },
    )
  ).products[0];
  assert.equal(
    Number(businessCatalog.variants[0].calculated_price.calculated_amount),
    80,
  );
  proved.push(
    "Same native product and sales channel: personal90/Company80; commerce context is independent from channel.",
  );
  async function cart(business) {
    const prefix = business ? cp : "/store";
    let c = (
      await api(prefix + "/carts", {
        method: "POST",
        auth: alice,
        body: {
          region_id: f.region_id,
          sales_channel_id: f.sales_channel_id,
          ...(!business
            ? {
                email: customer.email,
                billing_address: addr,
                shipping_address: addr,
              }
            : {}),
        },
      })
    ).cart;
    c = (
      await api(`${prefix}/carts/${c.id}/line-items`, {
        method: "POST",
        auth: alice,
        body: { variant_id: variant, quantity: 1 },
      })
    ).cart;
    assert.equal(Number(c.items[0].unit_price), business ? 80 : 90);
    return { cart: c, prefix, business };
  }
  const campaigns = {},
    promos = {};
  for (const kind of ["b2c", "b2b"]) {
    const campaign = (
      await api("/admin/campaigns", {
        method: "POST",
        body: {
          name: `Guide campaign ${kind} ${stamp}`,
          campaign_identifier: `GUIDE${kind}${stamp}`,
          budget: { type: "usage", limit: 10 },
        },
      })
    ).campaign;
    campaigns[kind] = campaign;
    const promo = (
      await api("/admin/promotions", {
        method: "POST",
        body: {
          code: `GUIDE${kind}${stamp}`.toUpperCase(),
          type: "standard",
          status: "active",
          is_automatic: false,
          campaign_id: campaign.id,
          rules: [],
          application_method: {
            type: "percentage",
            target_type: "items",
            allocation: "across",
            value: 10,
          },
        },
      })
    ).promotion;
    promos[kind] = promo;
    cleanup.push(() =>
      api(`/admin/promotions/${promo.id}`, {
        method: "POST",
        body: { status: "draft" },
      }),
    );
    await api(`/admin/b2b/promotions/${promo.id}/audience`, {
      method: "POST",
      body: { commerce_types: [kind] },
    });
    assert.deepEqual(
      (await api(`/admin/b2b/promotions/${promo.id}/audience`)).commerce_types,
      [kind],
    );
  }
  async function discount(entry, code) {
    entry.cart = (
      await api(`${entry.prefix}/carts/${entry.cart.id}/promotions`, {
        method: "POST",
        auth: alice,
        body: { promo_codes: [code] },
      })
    ).cart;
    return entry.cart.items
      .flatMap((i) => i.adjustments || [])
      .reduce((sum, a) => sum + Number(a.amount), 0);
  }
  for (const business of [false, true])
    for (const kind of ["b2c", "b2b"]) {
      const entry = await cart(business);
      assert.equal(
        await discount(entry, promos[kind].code),
        (business ? "b2b" : "b2c") === kind ? (business ? 8 : 9) : 0,
      );
    }
  proved.push(
    "B2C-only and B2B-only promotions evaluate on the trusted purchase context, not the merchant UI label.",
  );
  const placed = [];
  for (const business of [false, true]) {
    const entry = await cart(business);
    await discount(entry, promos[business ? "b2b" : "b2c"].code);
    await api(`${entry.prefix}/carts/${entry.cart.id}/shipping-methods`, {
      method: "POST",
      auth: alice,
      body: { option_id: f.shipping_option_id },
    });
    if (business)
      await api(`${entry.prefix}/carts/${entry.cart.id}/payment-sessions`, {
        method: "POST",
        auth: alice,
        body: { provider_id: "pp_system_default", data: { guide: true } },
      });
    else {
      const pc = (
        await api("/store/payment-collections", {
          method: "POST",
          auth: alice,
          body: { cart_id: entry.cart.id },
        })
      ).payment_collection;
      await api(`/store/payment-collections/${pc.id}/payment-sessions`, {
        method: "POST",
        auth: alice,
        body: { provider_id: "pp_system_default" },
      });
    }
    const order = (
      await api(`${entry.prefix}/carts/${entry.cart.id}/complete`, {
        method: "POST",
        auth: alice,
        body: {},
      })
    ).order;
    placed.push(order.id);
  }
  for (const kind of ["b2c", "b2b"])
    assert.equal(
      Number(
        (await api(`/admin/campaigns/${campaigns[kind].id}?fields=id,*budget`))
          .campaign.budget.used,
      ),
      1,
    );
  proved.push(
    "Separate native Campaign budgets each used1 after their corresponding real manual checkout.",
  );
  const companyOrder = (
    await api("/admin/b2b/orders", {
      method: "POST",
      body: {
        company_id: company.id,
        region_id: f.region_id,
        sales_channel_id: f.sales_channel_id,
        items: [{ variant_id: variant, quantity: 1 }],
      },
    })
  ).order;
  assert.equal(Number(companyOrder.items[0].unit_price), 80);
  const b2cOrder = (
    await api("/admin/draft-orders", {
      method: "POST",
      body: {
        region_id: f.region_id,
        sales_channel_id: f.sales_channel_id,
        currency_code: "eur",
        items: [{ variant_id: variant, quantity: 1 }],
        billing_address: addr,
        shipping_address: addr,
      },
    })
  ).draft_order;
  assert.equal(Number(b2cOrder.items[0].unit_price), 90);
  await api(`/admin/draft-orders/${b2cOrder.id}/convert-to-order`, {
    method: "POST",
    body: {},
  });
  proved.push(
    "Merchant native/Company Order creation reuses the same Pricing engine with personal90/business80.",
  );
  const protectedCart = await cart(true);
  await api(
    `/store/products?cart_id=${protectedCart.cart.id}&region_id=${f.region_id}`,
    { auth: alice, status: [403, 404] },
  );
  await api(`/store/shipping-options?cart_id=${protectedCart.cart.id}`, {
    auth: alice,
    status: [403, 404],
  });
  proved.push(
    "Native catalogue/shipping cart_id query cannot bypass Company route authorization.",
  );
  console.log(
    `PASS ${calls} HTTP checks before cleanup; commerce context, prices, promotions, separate campaign budgets, checkout and merchant Orders`,
  );
} catch (e) {
  failure = { message: e.message, stack: e.stack };
  console.error(e.stack);
  process.exitCode = 1;
} finally {
  const errors = [];
  for (const action of cleanup.reverse())
    try {
      await action();
    } catch (e) {
      errors.push(e.message);
    }
  await mkdir("artifacts/b2b-guide", { recursive: true });
  await writeFile(
    "artifacts/b2b-guide/commerce-receipt.json",
    JSON.stringify(
      {
        result: failure || errors.length ? "failed" : "passed",
        checks: calls,
        trace,
        proved,
        cleanupErrors: errors,
        ...(failure ? { failure } : {}),
      },
      null,
      2,
    ),
  );
  if (errors.length) {
    console.error(errors);
    process.exitCode = 1;
  }
}
