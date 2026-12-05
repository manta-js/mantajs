import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";

// Isolated resources on the standalone Core demo. No shared fixture mutation.
const base = process.env.BACKEND_URL || "http://127.0.0.1:9102";
assert.match(base, /^http:\/\/(127\.0\.0\.1|localhost):9102$/);
const created = {},
  trace = [],
  cleanupErrors = [];
let admin,
  alice,
  colleague,
  key,
  failure,
  checks = 0;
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
  trace.push({ path, method, status: response.status });
  checks++;
  assert.ok(
    (Array.isArray(status) ? status : [status]).includes(response.status),
    `${method} ${path}: ${response.status} ${JSON.stringify(data)?.slice(0, 1000)}`,
  );
  return data;
}
const address = {
  first_name: "Parity",
  last_name: "Proof",
  address_1: "1 Synthetic Avenue",
  city: "Paris",
  postal_code: "75001",
  country_code: "fr",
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
  const aliceCustomer = (await api("/store/customers/me", { auth: alice }))
    .customer;
  const stamp = Date.now().toString(36);
  const credentials = {
    email: `store-parity-${stamp}@example.test`,
    password: "StoreParity!2026",
  };
  const registered = await api("/auth/customer/emailpass/register", {
    method: "POST",
    auth: null,
    body: credentials,
  });
  await api("/store/customers", {
    method: "POST",
    auth: registered.token,
    body: { email: credentials.email, first_name: "Parity", last_name: stamp },
  });
  colleague = (
    await api("/auth/customer/emailpass", {
      method: "POST",
      auth: null,
      body: credentials,
    })
  ).token;
  const target = (await api("/store/customers/me", { auth: colleague }))
    .customer;
  created.customer_id = target.id;
  const source = (
    await api(
      `/admin/products/${fixture.product_id}?fields=id,shipping_profile_id`,
    )
  ).product;
  const product = (
    await api("/admin/products", {
      method: "POST",
      status: [200, 201],
      body: {
        title: `Store parity ${stamp}`,
        handle: `store-parity-${stamp}`,
        status: "published",
        shipping_profile_id: source.shipping_profile_id,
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
  const company = (
    await api("/admin/b2b/companies", {
      method: "POST",
      status: 201,
      body: {
        name: `Store parity ${stamp}`,
        slug: `store-parity-${stamp}`,
        currency_code: "eur",
        billing_address: { ...address, label: "Billing" },
      },
    })
  ).company;
  created.company_id = company.id;
  const companyAdmin = `/admin/b2b/companies/${company.id}`;
  await api(`${companyAdmin}/addresses`, {
    method: "POST",
    status: 201,
    body: { ...address, kind: "shipping", label: "Shipping" },
  });
  for (const id of [aliceCustomer.id, target.id])
    await api(`${companyAdmin}/buyers`, {
      method: "POST",
      status: 201,
      body: { customer_id: id },
    });
  const root = `/store/b2b/companies/${company.id}`;
  const post = (path, body = {}, auth = alice, status = 200) =>
    api(root + path, { method: "POST", body, auth, status });
  const sharedAddress = (
    await post(
      "/addresses",
      {
        ...address,
        address_name: "Native default shipping",
        metadata: { proof: stamp },
        is_default_shipping: true,
      },
      alice,
      201,
    )
  ).address;
  assert.equal(sharedAddress.is_default_shipping, true);
  assert.equal(sharedAddress.metadata.proof, stamp);
  const concurrentDefaults = await Promise.all(
    ["One", "Two"].map((label) =>
      post(
        "/addresses",
        {
          ...address,
          address_name: `Concurrent ${label}`,
          is_default_shipping: true,
        },
        colleague,
        201,
      ),
    ),
  );
  const afterConcurrent = (await api(`${root}/addresses`, { auth: colleague }))
    .addresses;
  assert.equal(
    afterConcurrent.filter((value) => value.is_default_shipping).length,
    1,
    "Concurrent writes leave exactly one native Company shipping default",
  );
  await post(
    `/addresses/${sharedAddress.id}`,
    { is_default_shipping: true },
    colleague,
  );
  for (const entry of concurrentDefaults)
    await api(`${root}/addresses/${entry.address.id}`, {
      method: "DELETE",
      auth: colleague,
    });

  const editedAddress = (
    await post(`/addresses/${sharedAddress.id}`, { city: "Lyon" }, colleague)
  ).address;
  assert.equal(editedAddress.city, "Lyon");
  const nativeAddress = (
    await api(`${root}/addresses/${sharedAddress.id}`, { auth: colleague })
  ).address;
  assert.equal(nativeAddress.address_name, "Native default shipping");
  const billing = (
    await post(
      "/addresses",
      {
        ...address,
        address_name: "Native billing edit",
        is_default_billing: true,
      },
      colleague,
      201,
    )
  ).address;
  assert.equal(billing.is_default_billing, true);
  assert.equal(
    (await api(`${root}/addresses?kind=billing`, { auth: colleague })).count,
    1,
  );
  await api(`${root}/addresses/${billing.id}`, {
    method: "DELETE",
    auth: colleague,
    status: [400, 403],
  });
  await api(`${root}/addresses/${fixture.company_ids.A}`, {
    auth: colleague,
    status: [403, 404],
  });
  let cart = (
    await post(
      "/carts",
      {
        region_id: fixture.region_id,
        sales_channel_id: fixture.sales_channel_id,
      },
      alice,
      201,
    )
  ).cart;
  created.cart_id = cart.id;
  const addressBeforeTransfer = JSON.stringify({
    billing: cart.billing_address,
    shipping: cart.shipping_address,
  });
  const colleagueCart = (
    await post(`/carts/${cart.id}/customer`, {}, colleague)
  ).cart;
  assert.equal(colleagueCart.customer_id, target.id);
  assert.equal(
    JSON.stringify({
      billing: colleagueCart.billing_address,
      shipping: colleagueCart.shipping_address,
    }),
    addressBeforeTransfer,
  );
  cart = (await post(`/carts/${cart.id}/customer`, {}, alice)).cart;
  assert.equal(cart.customer_id, aliceCustomer.id);
  assert.equal(
    JSON.stringify({
      billing: cart.billing_address,
      shipping: cart.shipping_address,
    }),
    addressBeforeTransfer,
  );
  await post(
    `/carts/${cart.id}/customer`,
    { customer_id: target.id },
    alice,
    [400, 403],
  );

  assert.equal(
    cart.shipping_address.city,
    "Lyon",
    "Native default shipping selection uses Company-owned address",
  );
  await api(`${root}/addresses/${sharedAddress.id}`, {
    method: "DELETE",
    auth: colleague,
  });
  await api(`${root}/addresses/${sharedAddress.id}`, {
    auth: colleague,
    status: [403, 404],
  });
  cart = (
    await post(`/carts/${cart.id}/line-items`, {
      variant_id: product.variants[0].id,
      quantity: 2,
    })
  ).cart;
  await post(
    `/carts/${cart.id}/shipping-options/not-available/calculate`,
    { data: { synthetic: true } },
    alice,
    [403, 404],
  );
  await post(
    `/carts/${cart.id}/shipping-options/${fixture.shipping_option_id}/calculate`,
    { cart_id: "foreign_cart" },
    alice,
    [403, 404],
  );
  const nativeCollection = (
    await post("/payment-collections", { cart_id: cart.id })
  ).payment_collection;
  assert.ok(nativeCollection.id);
  assert.equal(
    (await post(`/carts/${cart.id}/payment-collections`)).payment_collection.id,
    nativeCollection.id,
  );
  await post(
    `/carts/${cart.id}/payment-collections`,
    { cart_id: "foreign_cart" },
    alice,
    [403, 404],
  );
  const taxed = (await post(`/carts/${cart.id}/taxes`)).cart;
  assert.equal(taxed.id, cart.id);
  assert.equal(taxed.total, cart.total);
  await post(`/carts/${cart.id}/shipping-methods`, {
    option_id: fixture.shipping_option_id,
  });
  cart = (
    await post(`/carts/${cart.id}/payment-sessions`, {
      provider_id: "pp_system_default",
    })
  ).cart;
  const collection = cart.payment_collection,
    session = collection.payment_sessions[0];
  assert.ok(session.id);
  const updated = await post(
    `/carts/${cart.id}/payment-sessions/${session.id}`,
    { client_data: { parity_probe: stamp } },
  );
  assert.equal(updated.payment_collection.id, collection.id);
  await post(
    `/carts/${cart.id}/payment-collections/wrong/payment-sessions/${session.id}`,
    { client_data: {} },
    alice,
    [403, 404],
  );
  await post(
    `/carts/${cart.id}/payment-sessions/not-this-cart`,
    { client_data: {} },
    alice,
    [403, 404],
  );
  await api(
    `/store/payment-collections/${collection.id}/payment-sessions/${session.id}`,
    {
      method: "POST",
      auth: alice,
      body: { client_data: {} },
      status: [403, 404],
    },
  );
  const order = (await post(`/carts/${cart.id}/complete`)).order;
  created.order_id = order.id;
  const before = (await api(`${root}/orders/${order.id}`, { auth: alice }))
    .order.b2b_context;
  const snapshot = JSON.stringify(before);
  const transfer = `/orders/${order.id}/transfer`;
  async function token() {
    const changes = (
      await api(
        `/admin/orders/${order.id}/changes?fields=id,status,change_type,actions.*`,
      )
    ).order_changes;
    const active = changes.find(
      (change) =>
        change.change_type === "transfer" && change.status === "requested",
    );
    const value = active?.actions.find(
      (action) => action.action === "TRANSFER_CUSTOMER",
    )?.details.token;
    assert.ok(value, "Native transfer workflow generated a real token");
    return value;
  }
  await post(
    `${transfer}/request`,
    { description: "Contact transfer, unchanged Company" },
    colleague,
  );
  const firstToken = await token();
  await post(`${transfer}/accept`, { token: "invalid" }, alice, [400, 403]);
  await post(`${transfer}/decline`, { token: firstToken }, alice);
  await post(`${transfer}/request`, {}, colleague);
  await post(`${transfer}/cancel`, {}, alice, [400, 403]);
  await post(`${transfer}/cancel`, {}, colleague);
  await post(`${transfer}/request`, {}, colleague);
  const revokedToken = await token();
  await api(`${companyAdmin}/buyers/${target.id}`, {
    method: "DELETE",
    status: 204,
  });
  await post(`${transfer}/accept`, { token: revokedToken }, alice, [403, 404]);
  await post(
    `${transfer}/accept`,
    { token: revokedToken },
    colleague,
    [403, 404],
  );
  await api(`${companyAdmin}/buyers`, {
    method: "POST",
    status: 201,
    body: { customer_id: target.id },
  });
  await post(`${transfer}/accept`, { token: revokedToken }, alice);
  const after = (await api(`${root}/orders/${order.id}`, { auth: colleague }))
    .order;
  assert.equal(after.customer_id, target.id);
  assert.equal(
    JSON.stringify(after.b2b_context),
    snapshot,
    "Native contact transfer preserves complete Company provenance",
  );
  assert.equal(
    (await api(`/store/orders?id[]=${order.id}`, { auth: colleague })).count,
    0,
  );
  await api(`/store/orders/${order.id}/transfer/request`, {
    method: "POST",
    auth: colleague,
    body: {},
    status: [403, 404],
  });
  // Return the company order through a current member after its creator was revoked.
  await api(`${companyAdmin}/buyers/${aliceCustomer.id}`, {
    method: "DELETE",
    status: 204,
  });
  const location = (await api("/admin/stock-locations?limit=1"))
    .stock_locations[0];
  const fulfilled = (
    await api(
      `/admin/orders/${order.id}/fulfillments?fields=id,fulfillments.*`,
      {
        method: "POST",
        body: {
          items: [{ id: order.items[0].id, quantity: 2 }],
          shipping_option_id: fixture.shipping_option_id,
          location_id: location.id,
          no_notification: true,
        },
      },
    )
  ).order;
  created.fulfillment_id = fulfilled.fulfillments.find(
    (value) => !value.canceled_at,
  )?.id;
  assert.ok(created.fulfillment_id);
  const sourceOption = (
    await api(`/admin/shipping-options/${fixture.shipping_option_id}`)
  ).shipping_option;
  const returnOption = (
    await api("/admin/shipping-options", {
      method: "POST",
      status: [200, 201],
      body: {
        name: `Parity return ${stamp}`,
        price_type: "flat",
        provider_id: sourceOption.provider_id,
        service_zone_id:
          sourceOption.service_zone_id || sourceOption.service_zone.id,
        shipping_profile_id:
          sourceOption.shipping_profile_id || sourceOption.shipping_profile.id,
        type: { label: "Parity Return", code: `parity-return-${stamp}` },
        prices: [{ currency_code: "eur", amount: 0 }],
        rules: [{ attribute: "is_return", operator: "eq", value: "true" }],
      },
    })
  ).shipping_option;
  created.shipping_option_id = returnOption.id;
  const returnBody = {
    order_id: order.id,
    items: [{ id: order.items[0].id, quantity: 1 }],
    return_shipping: { option_id: returnOption.id },
  };
  await api("/store/returns", {
    method: "POST",
    auth: colleague,
    body: returnBody,
    status: [403, 404],
  });
  await post("/returns", returnBody, alice, [403, 404]);
  const returned = (await post("/returns", returnBody, colleague)).return;
  created.return_id = returned.id;
  assert.equal(returned.order_id, order.id);
  assert.equal(
    JSON.stringify(
      (await api(`${root}/orders/${order.id}`, { auth: colleague })).order
        .b2b_context,
    ),
    snapshot,
  );
} catch (error) {
  failure = error.stack || error.message;
} finally {
  const cleanup = [];
  // Native return creates its own fulfillment. Cancel that first, then the return.
  if (created.return_id)
    cleanup.push([
      "return",
      async () => {
        const current = (
          await api(
            `/admin/returns/${created.return_id}?fields=id,status,*fulfillments`,
          )
        ).return;
        if (current.status === "received") return;
        for (const fulfillment of current.fulfillments ?? []) {
          if (!fulfillment.canceled_at)
            await api(`/admin/fulfillments/${fulfillment.id}/cancel`, {
              method: "POST",
              body: {},
            });
        }
        await api(`/admin/returns/${created.return_id}/cancel`, {
          method: "POST",
          body: {},
        });
      },
    ]);
  if (created.fulfillment_id)
    cleanup.push([
      "fulfillment",
      () =>
        api(
          `/admin/orders/${created.order_id}/fulfillments/${created.fulfillment_id}/cancel`,
          { method: "POST", body: {} },
        ),
    ]);
  if (created.order_id)
    cleanup.push([
      "order",
      () =>
        api(`/admin/orders/${created.order_id}/cancel`, {
          method: "POST",
          body: {},
        }),
    ]);
  if (created.shipping_option_id)
    cleanup.push([
      "shipping option",
      () =>
        api(`/admin/shipping-options/${created.shipping_option_id}`, {
          method: "DELETE",
        }),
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
  if (created.customer_id)
    cleanup.push([
      "customer",
      () =>
        api(`/admin/customers/${created.customer_id}`, { method: "DELETE" }),
    ]);
  for (const [resource, action] of cleanup)
    try {
      await action();
    } catch (error) {
      cleanupErrors.push({ resource, error: error.message });
    }
  await mkdir("artifacts/b2b-core-v2", { recursive: true });
  await writeFile(
    "artifacts/b2b-core-v2/store-parity.json",
    JSON.stringify(
      {
        backend: base,
        checks,
        result: failure || cleanupErrors.length ? "failed" : "passed",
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
assert.equal(failure, undefined, failure);
assert.deepEqual(cleanupErrors, []);
console.log(
  `PASS ${checks} HTTP checks: company tax/session/return and native contact-transfer request/decline/cancel/accept/revocation, immutable provenance`,
);
