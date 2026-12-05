import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";

// Real HTTP proof against an isolated synthetic Core-only Medusa application.
// It never changes a default tax rate: its tax rule targets only its own product.
const base = process.env.BACKEND_URL || "http://127.0.0.1:9102";
assert.match(base, /^http:\/\/(127\.0\.0\.1|localhost):\d+$/);
const output = "artifacts/b2b-core-v2/native-features.json";
let admin,
  alice,
  key,
  checks = 0;
const trace = [],
  assertions = [],
  created = {},
  cleanupErrors = [];
let result = "failed",
  failure;
async function api(
  path,
  { method = "GET", body, auth = admin, status = 200 } = {},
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
  const data = await response.json().catch(() => null);
  checks++;
  trace.push({ method, path, status: response.status });
  assert.ok(
    (Array.isArray(status) ? status : [status]).includes(response.status),
    `${method} ${path}: ${response.status} ${JSON.stringify(data)?.slice(0, 900)}`,
  );
  return data;
}
const close = (a, b) =>
  assert.ok(Math.abs(Number(a) - Number(b)) < 0.001, `${a} must equal ${b}`);
function proved(name) {
  assertions.push(name);
}
const address = {
  first_name: "Camille",
  last_name: "Native proof",
  company: "Native proof company",
  address_1: "34 Synthetic Avenue",
  city: "Paris",
  postal_code: "75011",
  country_code: "fr",
  phone: "+33123456789",
};
try {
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
  const customer = (await api("/store/customers/me", { auth: alice })).customer;
  const stamp = Date.now().toString(36);
  const sourceProduct = (
    await api(
      `/admin/products/${fixture.product_id}?fields=id,shipping_profile_id`,
    )
  ).product;
  const product = (
    await api("/admin/products", {
      method: "POST",
      status: [200, 201],
      body: {
        title: `Native feature proof ${stamp}`,
        handle: `native-feature-proof-${stamp}`,
        status: "published",
        shipping_profile_id: sourceProduct.shipping_profile_id,
        sales_channels: [{ id: fixture.sales_channel_id }],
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
  created.product_id = product.id;
  const variant = product.variants[0].id;
  const company = (
    await api("/admin/b2b/companies", {
      method: "POST",
      status: 201,
      body: {
        name: `Native feature proof ${stamp}`,
        slug: `native-feature-proof-${stamp}`,
        currency_code: "eur",
        billing_address: { ...address, label: "Billing" },
      },
    })
  ).company;
  created.company_id = company.id;
  await api(`/admin/b2b/companies/${company.id}/addresses`, {
    method: "POST",
    status: 201,
    body: { ...address, kind: "shipping", label: "Delivery" },
  });
  await api(`/admin/b2b/companies/${company.id}/buyers`, {
    method: "POST",
    status: 201,
    body: { customer_id: customer.id },
  });
  const taxRegions = (await api("/admin/tax-regions?country_code=fr"))
    .tax_regions;
  const taxRegion = taxRegions.find((region) => !region.province_code);
  assert.ok(taxRegion, "Synthetic France tax region exists");
  const taxRate = (
    await api("/admin/tax-rates", {
      method: "POST",
      status: [200, 201],
      body: {
        tax_region_id: taxRegion.id,
        code: `PROOF20${stamp}`,
        name: "Synthetic product VAT proof",
        rate: 20,
        is_default: false,
        is_combinable: false,
        rules: [{ reference: "product", reference_id: product.id }],
      },
    })
  ).tax_rate;
  created.tax_rate_id = taxRate.id;
  const root = `/store/b2b/companies/${company.id}`;
  async function createCart(business, quantity = 1) {
    const cartRoot = business ? `${root}/carts` : "/store/carts";
    let cart = (
      await api(cartRoot, {
        method: "POST",
        auth: alice,
        status: [200, 201],
        body: {
          region_id: fixture.region_id,
          sales_channel_id: fixture.sales_channel_id,
          ...(business
            ? {
                email: "native-checkout@example.test",
                shipping_address: { phone: address.phone },
              }
            : {
                email: customer.email,
                shipping_address: address,
                billing_address: address,
              }),
        },
      })
    ).cart;
    cart = (
      await api(`${cartRoot}/${cart.id}/line-items`, {
        method: "POST",
        auth: alice,
        body: { variant_id: variant, quantity },
      })
    ).cart;
    return { cart, cartRoot };
  }
  const personal = await createCart(false),
    business = await createCart(true);
  close(personal.cart.items[0].unit_price, 100);
  close(business.cart.items[0].unit_price, 100);
  close(personal.cart.tax_total, 20);
  close(business.cart.tax_total, personal.cart.tax_total);
  proved(
    "Native product-specific tax applies equally to B2C and B2B; B2B does not imply exemption",
  );

  const priceList = (
    await api("/admin/price-lists", {
      method: "POST",
      body: {
        title: `Company native feature prices ${stamp}`,
        description: "Isolated native feature proof",
        type: "override",
        status: "active",
        rules: { company_id: [company.id] },
        prices: [{ variant_id: variant, currency_code: "eur", amount: 80 }],
      },
    })
  ).price_list;
  created.price_list_id = priceList.id;
  let cart = (
    await api(
      `${root}/carts/${business.cart.id}/line-items/${business.cart.items[0].id}`,
      {
        method: "POST",
        auth: alice,
        body: { quantity: 1 },
      },
    )
  ).cart;
  close(cart.items[0].unit_price, 80);
  close(cart.tax_total, 16);
  proved("Native recalculation applies company price and the same tax engine");
  const linePromotion = (
    await api("/admin/promotions", {
      method: "POST",
      body: {
        code: `NATIVEITEM${stamp.toUpperCase()}`,
        type: "standard",
        status: "active",
        is_automatic: false,
        rules: [
          { attribute: "company_id", operator: "in", values: [company.id] },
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
  created.line_promotion_id = linePromotion.id;
  cart = (
    await api(`${root}/carts/${cart.id}/promotions`, {
      method: "POST",
      auth: alice,
      body: { promo_codes: [linePromotion.code], action: "add" },
    })
  ).cart;
  assert.ok(cart.discount_total > 0);
  const lineDiscount = Number(cart.discount_total);
  const shippingPromotion = (
    await api("/admin/promotions", {
      method: "POST",
      body: {
        code: `NATIVESHIP${stamp.toUpperCase()}`,
        type: "standard",
        status: "active",
        is_automatic: true,
        rules: [
          { attribute: "company_id", operator: "in", values: [company.id] },
        ],
        application_method: {
          type: "percentage",
          target_type: "shipping_methods",
          allocation: "across",
          value: 100,
        },
      },
    })
  ).promotion;
  created.shipping_promotion_id = shippingPromotion.id;
  cart = (
    await api(`${root}/carts/${cart.id}/shipping-methods`, {
      method: "POST",
      auth: alice,
      body: { option_id: fixture.shipping_option_id },
    })
  ).cart;
  close(cart.shipping_total, 0);
  assert.ok(cart.discount_total >= lineDiscount);
  const personalWithCode = (
    await api(`/store/carts/${personal.cart.id}/promotions`, {
      method: "POST",
      auth: alice,
      body: { promo_codes: [linePromotion.code] },
    })
  ).cart;
  close(personalWithCode.discount_total, 0);
  proved(
    "Coded item and automatic shipping promotions use company context without leaking to B2C",
  );
  await api(`${root}/carts/${cart.id}/payment-sessions`, {
    method: "POST",
    auth: alice,
    body: { provider_id: "pp_system_default" },
  });
  const placed = (
    await api(`${root}/carts/${cart.id}/complete`, {
      method: "POST",
      auth: alice,
      body: {},
    })
  ).order;
  created.checkout_order_id = placed.id;
  async function companyOrder(id) {
    const order = (await api(`/admin/b2b/orders/${id}`)).order;
    assert.equal(order.b2b_context.company_id, company.id);
    return order;
  }
  let order = await companyOrder(placed.id);
  const originalSnapshot = JSON.stringify(order.b2b_context.snapshot);
  const nativePaymentView = (
    await api(
      `/admin/orders/${order.id}?fields=id,payment_collections.payments.*`,
    )
  ).order;
  const payment = nativePaymentView.payment_collections.flatMap(
    (collection) => collection.payments || [],
  )[0];
  assert.ok(payment?.id, "Manual native payment was authorized on checkout");
  const captured = (
    await api(`/admin/payments/${payment.id}/capture`, {
      method: "POST",
      body: {},
    })
  ).payment;
  close(
    captured.captures.reduce((sum, capture) => sum + Number(capture.amount), 0),
    order.total,
  );
  const refunded = (
    await api(`/admin/payments/${payment.id}/refund`, {
      method: "POST",
      body: { amount: 5, note: "Synthetic partial refund proof" },
    })
  ).payment;
  close(
    refunded.refunds.reduce((sum, refund) => sum + Number(refund.amount), 0),
    5,
  );
  await companyOrder(order.id);
  proved("Native capture and partial refund preserve company attribution");
  const location = (await api("/admin/stock-locations?limit=1"))
    .stock_locations[0];
  assert.ok(location?.id);
  const item = order.items[0];
  order = (
    await api(
      `/admin/orders/${order.id}/fulfillments?fields=id,items.*,fulfillments.*`,
      {
        method: "POST",
        body: {
          items: [{ id: item.id, quantity: 1 }],
          shipping_option_id: fixture.shipping_option_id,
          location_id: location.id,
          no_notification: true,
        },
      },
    )
  ).order;
  const fulfillment = order.fulfillments.find((value) => !value.canceled_at);
  assert.ok(fulfillment?.id);
  order = (
    await api(
      `/admin/orders/${order.id}/fulfillments/${fulfillment.id}/shipments?fields=id,items.*,fulfillments.*`,
      {
        method: "POST",
        body: {
          items: [{ id: item.id, quantity: 1 }],
          no_notification: true,
        },
      },
    )
  ).order;
  assert.ok(
    order.fulfillments.find((value) => value.id === fulfillment.id).shipped_at,
  );
  order = (
    await api(
      `/admin/orders/${order.id}/fulfillments/${fulfillment.id}/mark-as-delivered?fields=id,items.*,fulfillments.*`,
      {
        method: "POST",
        body: { no_notification: true },
      },
    )
  ).order;
  assert.ok(
    order.fulfillments.find((value) => value.id === fulfillment.id)
      .delivered_at,
  );
  proved(
    "Native fulfillment, shipment and delivery work on a B2B checkout Order",
  );
  const returned = (
    await api("/admin/returns", {
      method: "POST",
      body: {
        order_id: order.id,
        location_id: location.id,
        no_notification: true,
      },
    })
  ).return;
  created.return_id = returned.id;
  await api(`/admin/returns/${returned.id}/request-items`, {
    method: "POST",
    body: { items: [{ id: item.id, quantity: 1 }] },
  });
  await api(`/admin/returns/${returned.id}/request`, {
    method: "POST",
    body: { no_notification: true },
  });
  await api(`/admin/returns/${returned.id}/receive`, {
    method: "POST",
    body: {},
  });
  await api(`/admin/returns/${returned.id}/receive-items`, {
    method: "POST",
    body: { items: [{ id: item.id, quantity: 1 }] },
  });
  const received = (
    await api(`/admin/returns/${returned.id}/receive/confirm`, {
      method: "POST",
      body: {},
    })
  ).return;
  assert.equal(received.status, "received");
  const afterReturn = await companyOrder(order.id);
  assert.equal(
    JSON.stringify(afterReturn.b2b_context.snapshot),
    originalSnapshot,
  );
  proved(
    "Native return request/receipt preserves immutable company transaction snapshot",
  );

  const merchant = (
    await api("/admin/b2b/orders", {
      method: "POST",
      status: 201,
      body: {
        company_id: company.id,
        email: "native-proof@example.test",
        shipping_phone: "+33123456789",
        region_id: fixture.region_id,
        sales_channel_id: fixture.sales_channel_id,
        items: [{ variant_id: variant, quantity: 1 }],
      },
    })
  ).order;
  created.edited_order_id = merchant.id;
  await api("/admin/order-edits", {
    method: "POST",
    body: {
      order_id: merchant.id,
      description: "Company-price order edit proof",
    },
  });
  const preview = (
    await api(`/admin/order-edits/${merchant.id}/items`, {
      method: "POST",
      body: {
        items: [{ variant_id: variant, quantity: 1 }],
      },
    })
  ).order_preview;
  assert.ok(
    preview.items.some(
      (row) => row.variant_id === variant && Number(row.unit_price) === 80,
    ),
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
  const edited = await companyOrder(merchant.id);
  assert.equal(edited.id, merchant.id);
  assert.equal(
    edited.items.reduce((sum, row) => sum + Number(row.quantity), 0),
    2,
  );
  for (const row of edited.items) close(row.unit_price, 80);
  proved(
    "Native Order edit recalculates added items with company price and preserves Order ID/context",
  );
  const canceled = (
    await api("/admin/b2b/orders", {
      method: "POST",
      status: 201,
      body: {
        company_id: company.id,
        email: "native-proof@example.test",
        shipping_phone: "+33123456789",
        region_id: fixture.region_id,
        sales_channel_id: fixture.sales_channel_id,
        items: [{ variant_id: variant, quantity: 1 }],
      },
    })
  ).order;
  created.canceled_order_id = canceled.id;
  const nativeCanceled = (
    await api(`/admin/orders/${canceled.id}/cancel`, {
      method: "POST",
      body: {},
    })
  ).order;
  assert.equal(nativeCanceled.status, "canceled");
  await companyOrder(canceled.id);
  proved("Native cancellation preserves company attribution and B2B history");
  assert.equal((await api(`/admin/orders?id[]=${placed.id}`)).count, 0);
  assert.equal(
    (await api(`${root}/orders?limit=100`, { auth: alice })).orders.some(
      (row) => row.id === canceled.id,
    ),
    true,
  );
  proved(
    "Native B2C list excludes B2B and company history retains canceled Orders",
  );
  result = "passed";
} catch (error) {
  failure = { name: error.name, message: error.message };
  throw error;
} finally {
  // Financial/return Orders remain as synthetic proof. Their commercial fixtures
  // are disabled/removed so later demonstration carts do not inherit test rules.
  const cleanup = [];
  for (const id of [
    created.line_promotion_id,
    created.shipping_promotion_id,
  ].filter(Boolean))
    cleanup.push([
      `promotion ${id}`,
      () =>
        api(`/admin/promotions/${id}`, {
          method: "POST",
          body: { status: "draft" },
        }),
    ]);
  if (created.price_list_id)
    cleanup.push([
      "price list",
      () =>
        api(`/admin/price-lists/${created.price_list_id}`, {
          method: "POST",
          body: { status: "draft" },
        }),
    ]);
  if (created.tax_rate_id)
    cleanup.push([
      "tax rate",
      () =>
        api(`/admin/tax-rates/${created.tax_rate_id}`, { method: "DELETE" }),
    ]);
  if (created.product_id)
    cleanup.push([
      "product",
      () =>
        api(`/admin/products/${created.product_id}`, {
          method: "POST",
          body: { status: "draft" },
        }),
    ]);
  if (created.company_id)
    cleanup.push([
      "company",
      () =>
        api(`/admin/b2b/companies/${created.company_id}`, {
          method: "POST",
          body: { status: "suspended" },
        }),
    ]);
  for (const [name, action] of cleanup) {
    try {
      await action();
    } catch (error) {
      cleanupErrors.push({ resource: name, message: error.message });
    }
  }
  await mkdir("artifacts/b2b-core-v2", { recursive: true });
  await writeFile(
    output,
    JSON.stringify(
      {
        backend: base,
        result,
        checks,
        assertions,
        created,
        trace,
        cleanupErrors,
        ...(failure ? { failure } : {}),
      },
      null,
      2,
    ),
  );
}
assert.equal(cleanupErrors.length, 0, JSON.stringify(cleanupErrors));
console.log(
  `PASS ${checks} HTTP checks: native taxes, company pricing/promotions, capture/refund, fulfillment/shipment/delivery, return, Order edit/cancel and attribution`,
);
