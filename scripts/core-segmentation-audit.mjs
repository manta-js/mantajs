import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
await mkdir("artifacts/core-segmentation-audit", { recursive: true });
const base = "http://127.0.0.1:9102",
  stamp = Date.now().toString(36);
let admin,
  alice,
  fixture,
  calls = 0,
  error;
const observations = [],
  trace = [],
  created = { products: [], channels: [], keys: [], lists: [], promotions: [] },
  cleanupErrors = [];
async function api(
  path,
  { method = "GET", body, auth = admin, key, status } = {},
) {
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
    `${method} ${path}: ${r.status} ${JSON.stringify(data)?.slice(0, 700)}`,
  );
  return data;
}
const record = (id, result, detail) =>
  observations.push({ id, result, detail });
const addr = {
  first_name: "Audit",
  last_name: "Synthetic",
  address_1: "1 Synthetic Avenue",
  city: "Paris",
  postal_code: "75001",
  country_code: "fr",
};
try {
  fixture = await api("/demo/config", { auth: null });
  assert.equal(fixture.core_demo, true);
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
  const customer = (
    await api("/store/customers/me", {
      auth: alice,
      key: fixture.publishable_key,
    })
  ).customer;
  const profile = (
    await api(
      `/admin/products/${fixture.product_id}?fields=id,shipping_profile_id`,
    )
  ).product.shipping_profile_id;
  const location = (await api("/admin/stock-locations?limit=1"))
    .stock_locations[0];
  assert.ok(location);
  created.location_id = location.id;
  const channels = {},
    keys = {};
  for (const kind of ["b2c", "b2b"]) {
    channels[kind] = (
      await api("/admin/sales-channels", {
        method: "POST",
        body: { name: `Core audit ${kind} ${stamp}` },
      })
    ).sales_channel;
    created.channels.push(channels[kind].id);
    await api(`/admin/stock-locations/${location.id}/sales-channels`, {
      method: "POST",
      body: { add: [channels[kind].id] },
    });
    const key = (
      await api("/admin/api-keys", {
        method: "POST",
        body: { title: `Core audit ${kind} ${stamp}`, type: "publishable" },
      })
    ).api_key;
    created.keys.push(key.id);
    keys[kind] = key.token;
    await api(`/admin/api-keys/${key.id}/sales-channels`, {
      method: "POST",
      body: { add: [channels[kind].id] },
    });
  }
  const products = {};
  for (const [kind, audiences] of [
    ["personal", ["b2c"]],
    ["business", ["b2b"]],
    ["shared", ["b2c", "b2b"]],
  ]) {
    products[kind] = (
      await api("/admin/products", {
        method: "POST",
        body: {
          title: `Core audit ${kind} ${stamp}`,
          handle: `core-audit-${kind}-${stamp}`,
          status: "published",
          shipping_profile_id: profile,
          sales_channels: audiences.map((k) => ({ id: channels[k].id })),
          options: [{ title: "Size", values: ["One"] }],
          variants: [
            {
              title: "One",
              sku: `AUDIT-${kind}-${stamp}`,
              options: { Size: "One" },
              manage_inventory: false,
              prices: [{ currency_code: "eur", amount: 100 }],
            },
          ],
        },
      })
    ).product;
    created.products.push(products[kind].id);
  }
  const company = (
    await api("/admin/b2b/companies", {
      method: "POST",
      body: {
        name: `Core audit ${stamp}`,
        slug: `core-audit-${stamp}`,
        currency_code: "eur",
        billing_address: { ...addr, label: "Billing" },
      },
    })
  ).company;
  created.company_id = company.id;
  await api(`/admin/b2b/companies/${company.id}/addresses`, {
    method: "POST",
    body: { ...addr, kind: "shipping", label: "Delivery" },
  });
  await api(`/admin/b2b/companies/${company.id}/buyers`, {
    method: "POST",
    body: { customer_id: customer.id },
  });
  const cp = `/store/b2b/companies/${company.id}`;
  for (const kind of ["b2c", "b2b"]) {
    const result = await api(
      `/store/products?limit=100&region_id=${fixture.region_id}`,
      { auth: null, key: keys[kind] },
    );
    const ids = result.products.map((p) => p.id);
    assert.ok(ids.includes(products.shared.id));
    assert.equal(ids.includes(products.personal.id), kind === "b2c");
    assert.equal(ids.includes(products.business.id), kind === "b2b");
  }
  record(
    "S1",
    "supported",
    "Native public keys and channels select personal/business/shared products without duplicating the shared product or SKU.",
  );
  await api(`${cp}/products?region_id=${fixture.region_id}`, {
    auth: null,
    key: keys.b2b,
    status: 401,
  });
  const publicBusiness = (
    await api(
      `/store/products/${products.business.id}?region_id=${fixture.region_id}`,
      { auth: null, key: keys.b2b },
    )
  ).product;
  assert.equal(publicBusiness.id, products.business.id);
  record(
    "S2",
    "requires_policy",
    "The B2B publishable key permits anonymous native product reads; Company route still requires authentication. A channel is not Company authorization.",
  );
  const create = async (business, channel = "b2b", product = "shared") => {
    const prefix = business ? cp : "/store";
    let cart = (
      await api(`${prefix}/carts`, {
        method: "POST",
        auth: alice,
        key: keys[channel],
        body: {
          region_id: fixture.region_id,
          sales_channel_id: channels[channel].id,
          ...(!business
            ? {
                email: customer.email,
                shipping_address: addr,
                billing_address: addr,
              }
            : {}),
        },
      })
    ).cart;
    cart = (
      await api(`${prefix}/carts/${cart.id}/line-items`, {
        method: "POST",
        auth: alice,
        key: keys[channel],
        body: { variant_id: products[product].variants[0].id, quantity: 1 },
      })
    ).cart;
    return { cart, prefix, key: keys[channel], business, channel };
  };
  await api("/store/carts", {
    method: "POST",
    auth: alice,
    key: keys.b2c,
    body: { region_id: fixture.region_id, sales_channel_id: channels.b2b.id },
    status: [400, 403],
  });
  const nativeBusiness = await create(false, "b2b", "business");
  assert.equal(nativeBusiness.cart.sales_channel_id, channels.b2b.id);
  const companyPersonal = await create(true, "b2c");
  assert.equal(companyPersonal.cart.sales_channel_id, channels.b2c.id);
  record(
    "S3",
    "requires_policy",
    "Key/channel mismatch is rejected, but a personal cart can use the B2B channel and a Company cart can use the B2C channel. No mode/channel mapping exists in Core0.2.0.",
  );
  const channelList = (
    await api("/admin/price-lists", {
      method: "POST",
      body: {
        title: `Channel price audit ${stamp}`,
        description: "Synthetic",
        status: "active",
        type: "override",
        rules: { sales_channel_id: [channels.b2b.id] },
        prices: [
          {
            variant_id: products.shared.variants[0].id,
            currency_code: "eur",
            amount: 60,
          },
        ],
      },
    })
  ).price_list;
  created.lists.push(channelList.id);
  const byChannel = await create(true, "b2b");
  assert.equal(Number(byChannel.cart.items[0].unit_price), 60);
  const cat = (
    await api(`${cp}/products?region_id=${fixture.region_id}`, {
      auth: alice,
      key: keys.b2b,
    })
  ).products.find((p) => p.id === products.shared.id);
  assert.equal(
    Number(cat.variants[0].calculated_price.calculated_amount),
    60,
    "Company catalogue must match the cart channel price",
  );
  record(
    "S4",
    "corrected",
    "A PriceList sales_channel_id rule selects60EUR in both Company catalogue and cart.",
  );
  const multi = (
    await api("/admin/api-keys", {
      method: "POST",
      body: { title: `Core audit multi ${stamp}`, type: "publishable" },
    })
  ).api_key;
  created.keys.push(multi.id);
  await api(`/admin/api-keys/${multi.id}/sales-channels`, {
    method: "POST",
    body: { add: [channels.b2c.id, channels.b2b.id] },
  });
  await api(`${cp}/products?region_id=${fixture.region_id}`, {
    auth: alice,
    key: multi.token,
    status: 400,
  });
  for (const [kind, amount] of [
    ["b2c", 100],
    ["b2b", 60],
  ]) {
    const selected = (
      await api(
        `${cp}/products?region_id=${fixture.region_id}&sales_channel_id=${channels[kind].id}`,
        { auth: alice, key: multi.token },
      )
    ).products.find((p) => p.id === products.shared.id);
    assert.equal(
      Number(selected.variants[0].calculated_price.calculated_amount),
      amount,
    );
  }
  record(
    "S11",
    "corrected",
    "A multi-channel key must select its catalogue channel explicitly;100EUR on personal channel and60EUR on business channel.",
  );

  await api(`/admin/price-lists/${channelList.id}`, {
    method: "POST",
    body: { status: "draft" },
  });
  const group = (
    await api("/admin/b2b/company-groups", {
      method: "POST",
      body: { name: `Core audit group ${stamp}` },
    })
  ).company_group;
  created.group_id = group.id;
  await api(`/admin/b2b/company-groups/${group.id}/companies`, {
    method: "POST",
    body: { company_ids: [company.id] },
  });
  const groupList = (
    await api("/admin/price-lists", {
      method: "POST",
      body: {
        title: `Company group price audit ${stamp}`,
        description: "Synthetic",
        status: "active",
        type: "override",
        rules: { company_group_ids: [group.id] },
        prices: [
          {
            variant_id: products.shared.variants[0].id,
            currency_code: "eur",
            amount: 80,
          },
        ],
      },
    })
  ).price_list;
  created.lists.push(groupList.id);
  const personal = await create(false, "b2c"),
    business = await create(true, "b2b");
  assert.equal(Number(personal.cart.items[0].unit_price), 100);
  assert.equal(Number(business.cart.items[0].unit_price), 80);
  record(
    "S5",
    "supported",
    "One CompanyGroup PriceList gives80EUR to its Company while personal pricing stays100EUR; shared native variant/SKU identity preserved.",
  );
  const campaign = (
    await api("/admin/campaigns", {
      method: "POST",
      body: {
        name: `Core audit shared campaign ${stamp}`,
        campaign_identifier: `COREAUDIT${stamp}`,
        budget: { type: "usage", limit: 10 },
      },
    })
  ).campaign;
  created.campaign_id = campaign.id;
  async function promotion(label, rules = [], campaign_id) {
    const row = (
      await api("/admin/promotions", {
        method: "POST",
        body: {
          code: `AUDIT${label}${stamp}`.toUpperCase(),
          type: "standard",
          status: "active",
          is_automatic: false,
          rules,
          ...(campaign_id ? { campaign_id } : {}),
          application_method: {
            type: "percentage",
            target_type: "items",
            allocation: "across",
            value: 10,
          },
        },
      })
    ).promotion;
    created.promotions.push(row.id);
    return row;
  }
  async function coupon(entry, code) {
    entry.cart = (
      await api(`${entry.prefix}/carts/${entry.cart.id}/promotions`, {
        method: "POST",
        auth: alice,
        key: entry.key,
        body: {
          promo_codes: [code],
          ...(entry.business ? { action: "replace" } : {}),
        },
      })
    ).cart;
    return entry.cart.items
      .flatMap((i) => i.adjustments || [])
      .reduce((s, a) => s + Number(a.amount), 0);
  }
  const global = await promotion("GLOBAL", [], campaign.id);
  assert.equal(await coupon(personal, global.code), 10);
  assert.equal(await coupon(business, global.code), 8);
  record(
    "S6",
    "missing_scope",
    "A promotion with no audience condition discounts both personal and Company carts; moving it to a B2C/B2B Admin menu would not isolate eligibility.",
  );
  const channelPromo = await promotion("CHANNEL", [
    {
      attribute: "sales_channel_id",
      operator: "in",
      values: [channels.b2b.id],
    },
  ]);
  const promoPersonal = await create(false, "b2c"),
    promoBusiness = await create(true, "b2b");
  assert.equal(await coupon(promoPersonal, channelPromo.code), 0);
  assert.equal(await coupon(promoBusiness, channelPromo.code), 8);
  const personalOnB2b = await create(false, "b2b");
  assert.equal(await coupon(personalOnB2b, channelPromo.code), 10);
  record(
    "S7",
    "supported_with_limit",
    "Native Promotion sales_channel_id rule works, but also discounts a personal cart on that channel. Channel eligibility does not imply Company context.",
  );
  const companyPromo = await promotion("COMPANY", [
    { attribute: "company_group_ids", operator: "in", values: [group.id] },
  ]);
  const p2 = await create(false, "b2c"),
    b2 = await create(true, "b2b");
  assert.equal(await coupon(p2, companyPromo.code), 0);
  assert.equal(await coupon(b2, companyPromo.code), 8);
  record(
    "S8",
    "supported",
    "CompanyGroup promotion applies only to Company cart, using the same native promotion engine.",
  );
  const orders = [];
  for (const entry of [personal, business]) {
    await api(`${entry.prefix}/carts/${entry.cart.id}/shipping-methods`, {
      method: "POST",
      auth: alice,
      key: entry.key,
      body: { option_id: fixture.shipping_option_id },
    });
    if (entry.business)
      await api(`${entry.prefix}/carts/${entry.cart.id}/payment-sessions`, {
        method: "POST",
        auth: alice,
        key: entry.key,
        body: { provider_id: "pp_system_default" },
      });
    else {
      const collection = (
        await api("/store/payment-collections", {
          method: "POST",
          auth: alice,
          key: entry.key,
          body: { cart_id: entry.cart.id },
        })
      ).payment_collection;
      await api(
        `/store/payment-collections/${collection.id}/payment-sessions`,
        {
          method: "POST",
          auth: alice,
          key: entry.key,
          body: { provider_id: "pp_system_default" },
        },
      );
    }
    const order = (
      await api(`${entry.prefix}/carts/${entry.cart.id}/complete`, {
        method: "POST",
        auth: alice,
        key: entry.key,
        body: {},
      })
    ).order;
    assert.ok(order?.id);
    orders.push({
      id: order.id,
      business: entry.business,
      channel: entry.channel,
    });
  }
  created.orders = orders;
  const afterCampaign = (
    await api(`/admin/campaigns/${campaign.id}?fields=id,*budget`)
  ).campaign;
  assert.equal(Number(afterCampaign.budget.used), 2);
  const personalOrder = (
    await api(`/admin/orders/${orders[0].id}?fields=id,sales_channel_id`)
  ).order;
  assert.equal(personalOrder.sales_channel_id, channels.b2c.id);
  const businessContext = (
    await api(`/admin/b2b/orders/${orders[1].id}/context`)
  ).b2b_context;
  assert.equal(businessContext.company_id, company.id);
  record(
    "S9",
    "shared_budget",
    "Real personal and Company checkouts both consume one shared native Campaign budget:used=2. Separate promotions in one Campaign would still share that budget.",
  );
  const nativeList = await api(
    `/admin/orders?id[]=${orders[0].id}&id[]=${orders[1].id}`,
  );
  assert.equal(nativeList.count, 1);
  assert.equal(nativeList.orders[0].id, orders[0].id);
  const b2bList = await api(`/admin/b2b/orders?company_id=${company.id}`);
  assert.ok(b2bList.orders.some((o) => o.id === orders[1].id));
  record(
    "S10",
    "supported",
    "Native B2C and Core B2B lists remain separated by authoritative OrderContext, independent of channel labels.",
  );
  console.log(
    "PASS characterization:",
    observations.length,
    "scenarios;",
    calls,
    "HTTP calls before cleanup. Gaps are explicitly reported, not product acceptance passes.",
  );
} catch (e) {
  error = { name: e.name, message: e.message };
  console.error(e.stack);
  process.exitCode = 1;
} finally {
  const actions = [];
  for (const id of created.promotions)
    actions.push([
      `promotion ${id}`,
      () =>
        api(`/admin/promotions/${id}`, {
          method: "POST",
          body: { status: "draft" },
        }),
    ]);
  for (const id of created.lists)
    actions.push([
      `price list ${id}`,
      () =>
        api(`/admin/price-lists/${id}`, {
          method: "POST",
          body: { status: "draft" },
        }),
    ]);
  for (const id of created.products)
    actions.push([
      `product ${id}`,
      () =>
        api(`/admin/products/${id}`, {
          method: "POST",
          body: { status: "draft" },
        }),
    ]);
  for (const id of created.keys)
    actions.push([
      `key ${id}`,
      () =>
        api(`/admin/api-keys/${id}/revoke`, {
          method: "POST",
          body: { revoke_in: 0 },
        }),
    ]);
  for (const id of created.channels) {
    if (created.location_id)
      actions.push([
        `location channel ${id}`,
        () =>
          api(`/admin/stock-locations/${created.location_id}/sales-channels`, {
            method: "POST",
            body: { remove: [id] },
          }),
      ]);
    actions.push([
      `channel ${id}`,
      () =>
        api(`/admin/sales-channels/${id}`, {
          method: "POST",
          body: { is_disabled: true },
        }),
    ]);
  }
  if (created.company_id)
    actions.push([
      "company",
      () =>
        api(`/admin/b2b/companies/${created.company_id}`, {
          method: "POST",
          body: { status: "suspended" },
        }),
    ]);
  if (created.group_id)
    actions.push([
      "group",
      () =>
        api(`/admin/b2b/company-groups/${created.group_id}`, {
          method: "DELETE",
        }),
    ]);
  for (const [name, action] of actions)
    try {
      await action();
    } catch (e) {
      cleanupErrors.push({ name, message: e.message });
    }
  await writeFile(
    "artifacts/core-segmentation-audit/receipt.json",
    JSON.stringify(
      {
        date: new Date().toISOString(),
        base,
        result: error ? "failed" : "characterized",
        http_calls: calls,
        observations,
        created,
        trace,
        cleanupErrors,
        ...(error ? { error } : {}),
      },
      null,
      2,
    ),
  );
  if (cleanupErrors.length) {
    console.error("Cleanup failures", cleanupErrors);
    process.exitCode = 1;
  }
}
