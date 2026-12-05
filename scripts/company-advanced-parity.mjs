import assert from "node:assert/strict";
import { readFile, writeFile, mkdir } from "node:fs/promises";
const base = process.env.BACKEND_URL || "http://127.0.0.1:9102";
assert.match(base, /^http:\/\/(127\.0\.0\.1|localhost):9102$/);
const inventory = JSON.parse(
  await readFile("docs/b2b-guide/native-capabilities.json", "utf8"),
);
const stamp = Date.now().toString(36),
  trace = [],
  scenarios = [],
  cleanup = [],
  fixtures = {},
  snapshots = new Map(),
  assertions = new Set();
let token,
  key,
  fixture,
  company,
  variant,
  shipping,
  returnShipping,
  location,
  buyerToken;
const limitations = [];
function operation(method, path) {
  const p = path.split("?")[0];
  return (
    inventory.operations.find((o) => o.method === method && o.path === p) ||
    inventory.operations.find(
      (o) =>
        o.method === method &&
        new RegExp("^" + o.path.replace(/\{[^}]+\}/g, "[^/]+") + "$").test(p),
    )
  );
}
async function api(
  path,
  { method = "GET", body, expect = true, auth = token } = {},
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
  const d = await r.json().catch(() => null);
  trace.push({
    method,
    path,
    status: r.status,
    operationId: operation(method, path)?.id ?? null,
    positive: r.ok,
    ...(!r.ok ? { error: d } : {}),
  });
  assert.ok(
    !expect || r.ok,
    `${method} ${path}: ${r.status} ${JSON.stringify(d)}`,
  );
  return d;
}
const post = (p, b = {}) => api(p, { method: "POST", body: b }),
  del = (p) => api(p, { method: "DELETE" });
async function scenario(label, fn) {
  try {
    await fn();
    scenarios.push({ label, result: "passed" });
    console.log("PASS", label);
  } catch (e) {
    scenarios.push({ label, result: "failed", error: e.stack });
    console.error("FAIL", label, e.message);
  }
}
function preview(d) {
  assert.ok(d.order_preview);
  return d.order_preview;
}
function action(d, name) {
  const p = preview(d);
  const a = [
    ...(p.order_change.actions || []),
    ...p.items.flatMap((i) => i.actions || []),
    ...p.shipping_methods.flatMap((i) => i.actions || []),
  ].find((a) => a.action === name);
  assert.ok(a, `${name}: ${JSON.stringify(p.order_change)}`);
  assertions.add(`Native ${name} action exists in returned business preview`);
  return a;
}
async function deleteAction(path, id) {
  const d = await del(path),
    p = preview(d);
  const actions = [
    ...(p.order_change?.actions || []),
    ...p.items.flatMap((i) => i.actions || []),
    ...p.shipping_methods.flatMap((i) => i.actions || []),
  ];
  assert.ok(
    !actions.some((a) => a.id === id),
    "Removed action absent from native preview",
  );
  assertions.add(
    "Deleted action is absent from returned native item/shipping preview",
  );
  return d;
}
function priced(p) {
  assert.ok(p.items.some((i) => i.variant_id === variant));
  for (const i of p.items.filter((i) => i.variant_id === variant))
    assert.equal(Number(i.unit_price), 80);
  assertions.add(
    "Every own-variant line in checked Company Order or native preview uses Company price 80 EUR",
  );
}
async function context(id) {
  const o = (await api(`/admin/b2b/orders/${id}`)).order;
  assert.equal(o.b2b_context.company_id, company.id);
  assert.equal(JSON.stringify(o.b2b_context.snapshot), snapshots.get(id));
  priced(o);
  assertions.add(
    "Native lifecycle preserves immutable Company ID and exact original Company snapshot",
  );
  return o;
}
async function order() {
  const o = (
    await post("/admin/b2b/orders", {
      company_id: company.id,
      region_id: fixture.region_id,
      sales_channel_id: fixture.sales_channel_id,
      items: [{ variant_id: variant, quantity: 4 }],
    })
  ).order;
  assert.ok(o.id);
  priced(o);
  snapshots.set(o.id, JSON.stringify(o.b2b_context.snapshot));
  fixtures.orders.push(o.id);
  return o;
}
async function fulfill(o) {
  const d = await post(
    `/admin/orders/${o.id}/fulfillments?fields=id,*fulfillments`,
    {
      items: [{ id: o.items[0].id, quantity: 3 }],
      shipping_option_id: shipping,
      no_notification: true,
    },
  );
  assert.equal(d.order.fulfillments.length, 1);
  assertions.add(
    "Native physical fulfillment of three out of four Company Order units succeeds",
  );
  return d.order.fulfillments[0];
}
async function shippingActions(root, kind = "shipping-method") {
  let d = await post(`${root}/${kind}`, {
    shipping_option_id:
      kind.startsWith("inbound") || root.includes("/returns/")
        ? returnShipping
        : shipping,
  });
  let a = action(d, "SHIPPING_ADD");
  d = await post(`${root}/${kind}/${a.id}`, {
    custom_amount: 3,
    internal_note: "Advanced shipping revised",
  });
  assert.ok(preview(d).shipping_methods.some((m) => Number(m.amount) === 3));
  const removed = await deleteAction(`${root}/${kind}/${a.id}`, a.id);
  assert.ok(removed);
  return post(`${root}/${kind}`, {
    shipping_option_id:
      kind.startsWith("inbound") || root.includes("/returns/")
        ? returnShipping
        : shipping,
  });
}
try {
  fixture = await api("/demo/config");
  assert.equal(fixture.core_demo, true);
  key = fixture.publishable_key;
  token = (
    await post("/auth/user/emailpass", {
      email: "demo-admin@example.test",
      password: "DemoAdmin!2026",
    })
  ).token;
  const source = (
    await api(
      `/admin/products/${fixture.product_id}?fields=id,*shipping_profile`,
    )
  ).product;
  const p = (
    await post("/admin/products", {
      title: `Advanced lifecycle ${stamp}`,
      handle: `advanced-lifecycle-${stamp}`,
      status: "published",
      shipping_profile_id: source.shipping_profile.id,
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
    })
  ).product;
  fixtures.product = p.id;
  variant = p.variants[0].id;
  company = (
    await post("/admin/b2b/companies", {
      name: `Advanced lifecycle ${stamp}`,
      slug: `advanced-lifecycle-${stamp}`,
      currency_code: "eur",
      email: `advanced-${stamp}@example.test`,
      billing_address: {
        first_name: "Advanced",
        last_name: "Proof",
        address_1: "1 Synthetic Street",
        city: "Paris",
        postal_code: "75001",
        country_code: "fr",
      },
    })
  ).company;
  fixtures.company = company.id;
  buyerToken = (await post("/auth/customer/emailpass", fixture.alice)).token;
  const customer = (await api("/store/customers/me", { auth: buyerToken }))
    .customer;
  await post(`/admin/b2b/companies/${company.id}/buyers`, {
    customer_id: customer.id,
  });
  fixtures.buyer = customer.id;
  fixtures.address = (
    await post(`/admin/b2b/companies/${company.id}/addresses`, {
      kind: "shipping",
      label: "Advanced delivery",
      first_name: "Advanced",
      last_name: "Proof",
      address_1: "1 Synthetic Street",
      city: "Paris",
      postal_code: "75001",
      country_code: "fr",
    })
  ).address.id;

  fixtures.orders = [];
  fixtures.priceList = (
    await post("/admin/price-lists", {
      title: `Advanced lifecycle ${stamp}`,
      description: "Synthetic isolated company prices",
      type: "override",
      status: "active",
      rules: { company_id: [company.id] },
      prices: [{ variant_id: variant, currency_code: "eur", amount: 80 }],
    })
  ).price_list.id;
  shipping = fixture.shipping_option_id;
  const option = (await api(`/admin/shipping-options/${shipping}`))
    .shipping_option;
  location = (
    await api("/admin/stock-locations?fields=id,*fulfillment_sets")
  ).stock_locations.find((l) =>
    l.fulfillment_sets?.some(
      (s) => s.id === option.service_zone?.fulfillment_set_id,
    ),
  )?.id;
  assert.ok(
    location,
    "Seed shipping service zone links an actual fulfillment location",
  );
  returnShipping = (
    await post("/admin/shipping-options", {
      name: `Advanced returns ${stamp}`,
      price_type: "flat",
      service_zone_id: option.service_zone_id,
      shipping_profile_id: source.shipping_profile.id,
      provider_id: option.provider_id,
      type: {
        label: "Synthetic return",
        description: "Advanced lifecycle proof",
        code: `advanced-return-${stamp}`,
      },
      prices: [{ currency_code: "eur", amount: 0 }],
      rules: [{ attribute: "is_return", operator: "eq", value: "true" }],
    })
  ).shipping_option.id;
  fixtures.returnShipping = returnShipping;
  await scenario(
    "Native order edit actions update/delete items and shipping, confirm with Company prices",
    async () => {
      const o = await order(),
        root = `/admin/order-edits/${o.id}`;
      await fulfill(o);
      await post("/admin/order-edits", { order_id: o.id });
      const changes = (await api(`/admin/orders/${o.id}/changes`))
        .order_changes;
      const change = changes.find((c) => c.status === "pending");
      assert.ok(change);
      await post(`/admin/order-changes/${change.id}`, {
        internal_note: "Advanced lifecycle note",
      });
      assert.equal(
        (await api(`/admin/orders/${o.id}/changes`)).order_changes.find(
          (c) => c.id === change.id,
        ).internal_note,
        "Advanced lifecycle note",
      );
      let d = await post(`${root}/items`, {
        items: [{ variant_id: variant, quantity: 1 }],
      });
      priced(preview(d));
      priced((await api(`/admin/orders/${o.id}/preview`)).order);
      let a = action(d, "ITEM_ADD");
      d = await post(`${root}/items/${a.id}`, { quantity: 2 });
      assert.equal(Number(action(d, "ITEM_ADD").details.quantity), 2);
      await deleteAction(`${root}/items/${a.id}`, a.id);
      d = await post(`${root}/items`, {
        items: [{ variant_id: variant, quantity: 1 }],
      });
      priced(preview(d));
      d = await post(`${root}/items/item/${o.items[0].id}`, { quantity: 5 });
      assert.ok(
        preview(d).items.some(
          (i) => i.id === o.items[0].id && Number(i.quantity) === 5,
        ),
      );
      await shippingActions(root);
      await post(`${root}/request`, { no_notification: true });
      await post(`${root}/confirm`);
      const after = await context(o.id);
      assert.equal(
        after.items.reduce((n, i) => n + Number(i.quantity), 0),
        6,
      );
    },
  );
  await scenario(
    "Native Admin manual session initialization and Company checkout capture/refund",
    async () => {
      const o = await order();
      const pc = (
        await post("/admin/payment-collections", {
          order_id: o.id,
          amount: 320,
        })
      ).payment_collection;
      assert.equal(Number(pc.amount), 320);
      const initialized = (
        await post(`/admin/payment-collections/${pc.id}/payment-sessions`, {
          provider_id: "pp_system_default",
        })
      ).payment_collection;
      assert.ok(initialized.payment_sessions.length);
      assert.equal(initialized.payment_sessions[0].status, "pending");
      limitations.push({
        id: operation(
          "POST",
          `/admin/orders/${o.id}/payment-sessions/authorize`,
        ).id,
        result: "unverified-provider-dependent",
        reason:
          "Native system manual provider creates pending sessions; this Admin endpoint requires pending_authorization from a deferred provider. No fake session mutation used.",
      });
      const root = `/store/b2b/companies/${company.id}/carts`;
      const customerPost = (path, body = {}) =>
        api(path, { method: "POST", body, auth: buyerToken });
      let cart = (
        await customerPost(root, {
          region_id: fixture.region_id,
          sales_channel_id: fixture.sales_channel_id,
          address_id: fixtures.address,
        })
      ).cart;
      cart = (
        await customerPost(`${root}/${cart.id}/line-items`, {
          variant_id: variant,
          quantity: 4,
        })
      ).cart;
      await customerPost(`${root}/${cart.id}/shipping-methods`, {
        option_id: shipping,
      });
      await customerPost(`${root}/${cart.id}/payment-sessions`, {
        provider_id: "pp_system_default",
      });
      const checked = (await customerPost(`${root}/${cart.id}/complete`)).order;
      assert.ok(checked.id);
      fixtures.orders.push(checked.id);
      snapshots.set(checked.id, JSON.stringify(checked.b2b_context.snapshot));
      const native = (
        await api(
          `/admin/orders/${checked.id}?fields=id,*payment_collections.payments`,
        )
      ).order;
      const payment = native.payment_collections.flatMap((c) => c.payments)[0];
      assert.ok(payment);
      assert.equal(
        (await api(`/admin/payments/${payment.id}`)).payment.id,
        payment.id,
      );
      const listed = (await api(`/admin/payments?id=${payment.id}`)).payments;
      assert.ok(listed.some((p) => p.id === payment.id));
      const captured = (
        await post(`/admin/payments/${payment.id}/capture`, { amount: 320 })
      ).payment;
      assert.equal(
        captured.captures.reduce((n, c) => n + Number(c.amount), 0),
        320,
      );
      const refunded = (
        await post(`/admin/payments/${payment.id}/refund`, {
          amount: 80,
          note: "Synthetic advanced partial refund",
        })
      ).payment;
      assert.equal(
        refunded.refunds.reduce((n, r) => n + Number(r.amount), 0),
        80,
      );
      await context(checked.id);
    },
  );
  await scenario(
    "Native low-level manual fulfillment shipment and cancellation",
    async () => {
      const o = await order();
      const fulfillmentBody = {
        location_id: location,
        provider_id: "manual_manual",
        order_id: o.id,
        shipping_option_id: shipping,
        delivery_address: {
          first_name: "Advanced",
          last_name: "Proof",
          address_1: "1 Synthetic Street",
          city: "Paris",
          postal_code: "75001",
          country_code: "fr",
        },
        items: [
          {
            title: "Synthetic lifecycle item",
            sku: `advanced-${stamp}`,
            barcode: "",
            quantity: 1,
            line_item_id: o.items[0].id,
          },
        ],
        labels: [],
        data: {},
        metadata: { advanced: stamp },
      };
      const f = (await post("/admin/fulfillments", fulfillmentBody))
        .fulfillment;
      fixtures.fulfillments ??= [];
      fixtures.fulfillments.push(f.id);
      assert.equal(f.provider_id, "manual_manual");
      assert.equal(f.shipping_option_id, shipping);
      assert.equal(f.items[0].line_item_id, o.items[0].id);
      assert.equal(Number(f.items[0].quantity), 1);
      const shipped = (
        await post(`/admin/fulfillments/${f.id}/shipment`, { labels: [] })
      ).fulfillment;
      assert.ok(shipped.shipped_at);
      cleanup.push({
        resource: `fulfillments/${f.id}`,
        result: "shipped-manual-record-retained",
      });
      const second = (await post("/admin/fulfillments", fulfillmentBody))
        .fulfillment;
      fixtures.fulfillments.push(second.id);
      const canceled = (await post(`/admin/fulfillments/${second.id}/cancel`))
        .fulfillment;
      assert.ok(canceled.canceled_at);
      await context(o.id);
    },
  );
  await scenario(
    "Native Admin unpaid collection deletion and merchant mark-as-paid",
    async () => {
      const o = await order();
      let pc = (
        await post("/admin/payment-collections", {
          order_id: o.id,
          amount: 320,
        })
      ).payment_collection;
      assert.equal(
        (await del(`/admin/payment-collections/${pc.id}`)).deleted,
        true,
      );
      let n = (
        await api(`/admin/orders/${o.id}?fields=id,*payment_collections`)
      ).order;
      assert.ok(!n.payment_collections.some((c) => c.id === pc.id));
      pc = (
        await post("/admin/payment-collections", {
          order_id: o.id,
          amount: 320,
        })
      ).payment_collection;
      const paid = (
        await post(`/admin/payment-collections/${pc.id}/mark-as-paid`, {
          order_id: o.id,
        })
      ).payment_collection;
      assert.equal(paid.status, "completed");
      assert.equal(Number(paid.captured_amount), 320);
      await context(o.id);
    },
  );
  await scenario(
    "Native edit cancellation discards pending changes",
    async () => {
      const o = await order();
      await post("/admin/order-edits", { order_id: o.id });
      await post(`/admin/order-edits/${o.id}/items`, {
        items: [{ variant_id: variant, quantity: 1 }],
      });
      assert.equal((await del(`/admin/order-edits/${o.id}`)).deleted, true);
      assert.equal(
        (await context(o.id)).items.reduce((n, i) => n + Number(i.quantity), 0),
        4,
      );
    },
  );
  for (const kind of ["exchanges", "claims"])
    await scenario(
      `Native ${kind} inbound/outbound action CRUD and confirmed replacement Company price`,
      async () => {
        const o = await order();
        await fulfill(o);
        const field = kind === "claims" ? "claim" : "exchange",
          r = (
            await post(`/admin/${kind}`, {
              order_id: o.id,
              ...(kind === "claims" ? { type: "replace" } : {}),
            })
          )[field],
          root = `/admin/${kind}/${r.id}`;
        fixtures[kind] ??= [];
        fixtures[kind].push(r.id);
        if (kind === "claims") {
          let d = await post(`${root}/claim-items`, {
            items: [
              { id: o.items[0].id, quantity: 1, reason: "production_failure" },
            ],
          });
          let a = action(d, "WRITE_OFF_ITEM");
          d = await post(`${root}/claim-items/${a.id}`, { quantity: 2 });
          assert.equal(Number(action(d, "WRITE_OFF_ITEM").details.quantity), 2);
          await deleteAction(`${root}/claim-items/${a.id}`, a.id);
          await post(`${root}/claim-items`, {
            items: [
              { id: o.items[0].id, quantity: 1, reason: "production_failure" },
            ],
          });
        }
        let d = await post(`${root}/inbound/items`, {
          location_id: location,
          items: [{ id: o.items[0].id, quantity: 1 }],
        });
        let a = action(d, "RETURN_ITEM");
        d = await post(`${root}/inbound/items/${a.id}`, { quantity: 2 });
        assert.equal(Number(action(d, "RETURN_ITEM").details.quantity), 2);
        await deleteAction(`${root}/inbound/items/${a.id}`, a.id);
        await post(`${root}/inbound/items`, {
          location_id: location,
          items: [{ id: o.items[0].id, quantity: 1 }],
        });
        d = await post(`${root}/outbound/items`, {
          items: [{ variant_id: variant, quantity: 1 }],
        });
        priced(preview(d));
        a = action(d, "ITEM_ADD");
        d = await post(`${root}/outbound/items/${a.id}`, { quantity: 2 });
        assert.equal(Number(action(d, "ITEM_ADD").details.quantity), 2);
        await deleteAction(`${root}/outbound/items/${a.id}`, a.id);
        d = await post(`${root}/outbound/items`, {
          items: [{ variant_id: variant, quantity: 1 }],
        });
        priced(preview(d));
        await shippingActions(root, "inbound/shipping-method");
        await shippingActions(root, "outbound/shipping-method");
        await post(`${root}/request`, { no_notification: true });
        assert.equal((await api(root))[field].order_id, o.id);
        await context(o.id);
      },
    );
  for (const kind of ["exchanges", "claims"])
    await scenario(
      `Native ${kind} cancel request removes pending replacement`,
      async () => {
        const o = await order();
        await fulfill(o);
        const field = kind === "claims" ? "claim" : "exchange",
          r = (
            await post(`/admin/${kind}`, {
              order_id: o.id,
              ...(kind === "claims" ? { type: "replace" } : {}),
            })
          )[field];
        await post(`/admin/${kind}/${r.id}/inbound/items`, {
          location_id: location,
          items: [{ id: o.items[0].id, quantity: 1 }],
        });
        await post(`/admin/${kind}/${r.id}/outbound/items`, {
          items: [{ variant_id: variant, quantity: 1 }],
        });
        await post(`/admin/${kind}/${r.id}/request`, { no_notification: true });
        await post(`/admin/${kind}/${r.id}/cancel`, { no_notification: true });
        assert.ok((await api(`/admin/${kind}/${r.id}`))[field].canceled_at);
        await context(o.id);
      },
    );
  for (const kind of ["exchanges", "claims"])
    await scenario(
      `Native ${kind} DELETE request removes pending actions and releases Order`,
      async () => {
        const o = await order();
        await fulfill(o);
        const field = kind === "claims" ? "claim" : "exchange";
        const body = {
          order_id: o.id,
          ...(kind === "claims" ? { type: "replace" } : {}),
        };
        const r = (await post(`/admin/${kind}`, body))[field];
        await post(`/admin/${kind}/${r.id}/inbound/items`, {
          location_id: location,
          items: [{ id: o.items[0].id, quantity: 1 }],
        });
        const added = await post(`/admin/${kind}/${r.id}/outbound/items`, {
          items: [{ variant_id: variant, quantity: 1 }],
        });
        priced(preview(added));
        const active = (
          await api(`/admin/orders/${o.id}/changes`)
        ).order_changes.find(
          (c) =>
            c[field + "_id"] === r.id &&
            ["pending", "requested"].includes(c.status),
        );
        assert.ok(
          active,
          "Own pending replacement change exists before DELETE request",
        );
        const deleted = await del(`/admin/${kind}/${r.id}/request`);
        assert.equal(deleted.id, r.id);
        assert.equal(deleted.deleted, true);
        assert.equal(deleted.object, field);
        const remaining = (await api(`/admin/orders/${o.id}/changes`))
          .order_changes;
        assert.ok(
          !remaining.some((c) => c.id === active.id),
          "Deleted request's native change removed",
        );
        assert.ok(
          !remaining.some((c) => ["pending", "requested"].includes(c.status)),
          "No pending replacement survives deletion",
        );
        const listed = (await api(`/admin/${kind}?order_id=${o.id}`))[kind];
        assert.ok(
          !listed.some((c) => c.id === r.id),
          "Deleted native request absent from filtered resource list",
        );
        const after = await context(o.id);
        assert.equal(
          after.items.reduce((n, i) => n + Number(i.quantity), 0),
          4,
          "Deleting request does not add replacement item to placed Order",
        );
        assert.equal(
          Number(after.items[0].detail.fulfilled_quantity),
          3,
          "Original partial fulfillment preserved",
        );
        const fresh = (await post(`/admin/${kind}`, body))[field];
        assert.notEqual(
          fresh.id,
          r.id,
          "A fresh request can begin after DELETE released the Order",
        );
        assert.equal(
          (await del(`/admin/${kind}/${fresh.id}/request`)).deleted,
          true,
        );
        assertions.add(
          `Native DELETE /admin/${kind}/{id}/request deletes draft resource/actions and releases unchanged Company Order`,
        );
      },
    );
  await scenario(
    "Native return request action CRUD and receiving/dismissing action CRUD then confirm",
    async () => {
      const o = await order();
      await fulfill(o);
      let r = (
          await post("/admin/returns", {
            order_id: o.id,
            location_id: location,
          })
        ).return,
        root = `/admin/returns/${r.id}`;
      fixtures.returns ??= [];
      fixtures.returns.push(r.id);
      await post(root, { metadata: { advanced: stamp } });
      assert.equal((await api(root)).return.metadata.advanced, stamp);
      let d = await post(`${root}/request-items`, {
        items: [{ id: o.items[0].id, quantity: 2 }],
      });
      let a = action(d, "RETURN_ITEM");
      d = await post(`${root}/request-items/${a.id}`, { quantity: 3 });
      assert.equal(Number(action(d, "RETURN_ITEM").details.quantity), 3);
      await deleteAction(`${root}/request-items/${a.id}`, a.id);
      await post(`${root}/request-items`, {
        items: [{ id: o.items[0].id, quantity: 3 }],
      });
      await shippingActions(root);
      await post(`${root}/request`, { no_notification: true });
      await post(`${root}/receive`);
      assert.equal((await del(`${root}/receive`)).deleted, true);
      await post(`${root}/receive`);
      d = await post(`${root}/receive-items`, {
        items: [{ id: o.items[0].id, quantity: 1 }],
      });
      a = action(d, "RECEIVE_RETURN_ITEM");
      d = await post(`${root}/receive-items/${a.id}`, { quantity: 2 });
      assert.equal(
        Number(action(d, "RECEIVE_RETURN_ITEM").details.quantity),
        2,
      );
      await deleteAction(`${root}/receive-items/${a.id}`, a.id);
      await post(`${root}/receive-items`, {
        items: [{ id: o.items[0].id, quantity: 2 }],
      });
      d = await post(`${root}/dismiss-items`, {
        items: [{ id: o.items[0].id, quantity: 1 }],
      });
      a = action(d, "RECEIVE_DAMAGED_RETURN_ITEM");
      d = await post(`${root}/dismiss-items/${a.id}`, {
        quantity: 1,
        internal_note: "Damaged synthetic item",
      });
      assert.equal(
        action(d, "RECEIVE_DAMAGED_RETURN_ITEM").internal_note,
        "Damaged synthetic item",
      );
      await scenario("Native damaged return action deletion", async () => {
        await deleteAction(`${root}/dismiss-items/${a.id}`, a.id);
      });
      await del(`${root}/receive`);
      await post(`${root}/receive`);
      await post(`${root}/receive-items`, {
        items: [{ id: o.items[0].id, quantity: 2 }],
      });
      await post(`${root}/dismiss-items`, {
        items: [{ id: o.items[0].id, quantity: 1 }],
      });
      await post(`${root}/receive/confirm`);
      r = (await api(root)).return;
      assert.ok(r.received_at);
      assert.ok(["received", "partially_received"].includes(r.status));
      await context(o.id);
    },
  );
  await scenario(
    "Native return request deletion and cancellation",
    async () => {
      const o = await order();
      await fulfill(o);
      const r = (
        await post("/admin/returns", { order_id: o.id, location_id: location })
      ).return;
      await post(`/admin/returns/${r.id}/request-items`, {
        items: [{ id: o.items[0].id, quantity: 1 }],
      });
      assert.equal((await del(`/admin/returns/${r.id}/request`)).deleted, true);
      const next = (
        await post("/admin/returns", { order_id: o.id, location_id: location })
      ).return;
      await post(`/admin/returns/${next.id}/request-items`, {
        items: [{ id: o.items[0].id, quantity: 1 }],
      });
      await post(`/admin/returns/${next.id}/request`, {
        no_notification: true,
      });
      await post(`/admin/returns/${next.id}/cancel`, { no_notification: true });
      assert.ok((await api(`/admin/returns/${next.id}`)).return.canceled_at);
      await context(o.id);
    },
  );
} catch (e) {
  scenarios.push({ label: "fixture setup", result: "failed", error: e.stack });
  console.error(e.stack);
} finally {
  for (const [kind, ids] of [
    ["claims", fixtures.claims || []],
    ["exchanges", fixtures.exchanges || []],
    ["returns", fixtures.returns || []],
  ])
    for (const id of ids) {
      try {
        const field =
          kind === "claims"
            ? "claim"
            : kind === "exchanges"
              ? "exchange"
              : "return";
        const resource = (await api(`/admin/${kind}/${id}`))[field];
        if (resource.canceled_at || resource.received_at) {
          cleanup.push({
            resource: `${kind}/${id}`,
            result: resource.canceled_at
              ? "already-canceled"
              : "completed-return-retained",
          });
          continue;
        }
        const changes = (
          await api(`/admin/orders/${resource.order_id}/changes`)
        ).order_changes;
        const active = changes.find(
          (c) =>
            ["pending", "requested"].includes(c.status) &&
            (c.claim_id === id || c.exchange_id === id || c.return_id === id),
        );
        if (active) {
          const suffix =
            active.change_type === "return_receive" ? "receive" : "request";
          assert.equal(
            (await del(`/admin/${kind}/${id}/${suffix}`)).deleted,
            true,
          );
          cleanup.push({
            resource: `${kind}/${id}`,
            result: "pending-draft-deleted",
          });
          continue;
        }
        const returnId = kind === "returns" ? id : resource.return_id;
        if (returnId) {
          const ret = (
            await api(`/admin/returns/${returnId}?fields=id,*fulfillments`)
          ).return;
          for (const f of ret.fulfillments || [])
            if (!f.canceled_at) {
              const canceled = (
                await post(`/admin/fulfillments/${f.id}/cancel`)
              ).fulfillment;
              assert.ok(canceled.canceled_at);
            }
        }
        await post(`/admin/${kind}/${id}/cancel`, { no_notification: true });
        assert.ok((await api(`/admin/${kind}/${id}`))[field].canceled_at);
        cleanup.push({ resource: `${kind}/${id}`, result: "canceled" });
      } catch (e) {
        cleanup.push({ resource: id, error: e.message });
      }
    }
  for (const id of fixtures.orders || []) {
    try {
      const changes = (await api(`/admin/orders/${id}/changes`)).order_changes;
      for (const c of changes.filter((c) =>
        ["pending", "requested"].includes(c.status),
      )) {
        if (c.return_id)
          await api(
            `/admin/returns/${c.return_id}/${c.change_type === "return_receive" ? "receive" : "request"}`,
            { method: "DELETE", expect: false },
          );
        else if (c.exchange_id)
          await api(`/admin/exchanges/${c.exchange_id}/request`, {
            method: "DELETE",
            expect: false,
          });
        else if (c.claim_id)
          await api(`/admin/claims/${c.claim_id}/request`, {
            method: "DELETE",
            expect: false,
          });
        else
          await api(`/admin/order-edits/${id}`, {
            method: "DELETE",
            expect: false,
          });
      }
      const native = (await api(`/admin/orders/${id}?fields=id,*fulfillments`))
        .order;
      for (const f of native.fulfillments || [])
        if (!f.canceled_at)
          await api(`/admin/orders/${id}/fulfillments/${f.id}/cancel`, {
            method: "POST",
            body: { no_notification: true },
            expect: false,
          });
      const d = await api(`/admin/orders/${id}/cancel`, {
        method: "POST",
        body: { no_notification: true },
        expect: false,
      });
      cleanup.push({ resource: `orders/${id}`, result: d?.order?.status || d });
    } catch (e) {
      cleanup.push({ resource: id, error: e.message });
    }
  }
  for (const path of [
    fixtures.returnShipping &&
      `/admin/shipping-options/${fixtures.returnShipping}`,
    fixtures.priceList && `/admin/price-lists/${fixtures.priceList}`,

    fixtures.product && `/admin/products/${fixtures.product}`,
  ].filter(Boolean)) {
    try {
      cleanup.push({ resource: path, result: await del(path) });
    } catch (e) {
      cleanup.push({ resource: path, error: e.message });
    }
  }
  if (fixtures.company)
    try {
      const suspended = (
        await post(`/admin/b2b/companies/${fixtures.company}`, {
          status: "suspended",
        })
      ).company;
      assert.equal(suspended.status, "suspended");
      cleanup.push({
        resource: `companies/${fixtures.company}`,
        result: "suspended",
      });
    } catch (e) {
      cleanup.push({ resource: fixtures.company, error: e.message });
    }
  const operations = [
    ...new Set(
      trace
        .filter((t) => t.positive && t.operationId)
        .map((t) => t.operationId),
    ),
  ].map((id) => ({
    id,
    calls: trace.filter((t) => t.operationId === id && t.positive).length,
  }));
  const receipt = {
    generatedAt: new Date().toISOString(),
    nativeVersion: inventory.version,
    result: scenarios.every((s) => s.result === "passed") ? "passed" : "failed",
    scope:
      "Local Core-only synthetic native Company lifecycle business outcomes; no real PSP, global settings, region or tax changes",
    fixtures,
    assertions: [...assertions],
    limitations,
    scenarios,
    operations,
    trace,
    cleanup,
  };
  await mkdir("artifacts/b2b-guide", { recursive: true });
  await writeFile(
    "artifacts/b2b-guide/advanced-receipt.json",
    JSON.stringify(receipt, null, 2),
  );
  console.log(receipt.result, operations.length, "positive native operations");
  process.exitCode = receipt.result === "passed" ? 0 : 1;
}
