import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";

// Synthetic Core-only proof. No builds, process restarts, direct DB changes or external services.
const base = process.env.BACKEND_URL || "http://127.0.0.1:9102";
assert.match(base, /^http:\/\/(127\.0\.0\.1|localhost):\d+$/);
const trace = [],
  assertions = [],
  draftActionProof = [],
  inventoryProof = [],
  cleanupErrors = [],
  created = {
    companies: [],
    drafts: [],
    promotions: [],
    priceLists: [],
    managedConverted: [],
  };
let admin, key, failure;
async function api(
  path,
  { method = "GET", body, auth = admin, status = 200 } = {},
) {
  const response = await fetch(base + path, {
    method,
    headers: {
      "content-type": "application/json",
      ...(auth ? { authorization: `Bearer ${auth}` } : {}),
      ...(key ? { "x-publishable-api-key": key } : {}),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const data = await response.json().catch(() => null);
  trace.push({ method, path, status: response.status });
  assert.ok(
    (Array.isArray(status) ? status : [status]).includes(response.status),
    `${method} ${path}: ${response.status} ${JSON.stringify(data)?.slice(0, 900)}`,
  );
  return data;
}
const close = (actual, expected) =>
  assert.ok(
    Math.abs(Number(actual) - expected) < 0.001,
    `${actual} != ${expected}`,
  );
const address = {
  first_name: "Draft",
  last_name: "Parity",
  address_1: "1 Synthetic Draft Street",
  city: "Paris",
  postal_code: "75001",
  country_code: "fr",
};
const draftRoot = "/admin/b2b/draft-orders";
let converted;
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
  const stamp = Date.now().toString(36);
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
        title: `Draft parity ${stamp}`,
        handle: `draft-parity-${stamp}`,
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
  created.product = product.id;
  const variant = product.variants[0].id;
  async function company(letter) {
    const c = (
      await api("/admin/b2b/companies", {
        method: "POST",
        status: 201,
        body: {
          name: `Draft parity ${letter} ${stamp}`,
          slug: `draft-parity-${letter.toLowerCase()}-${stamp}`,
          currency_code: "eur",
          email: `draft-${letter.toLowerCase()}-${stamp}@example.test`,
          billing_address: { ...address, label: "Billing" },
        },
      })
    ).company;
    created.companies.push(c.id);
    const shipping = (
      await api(`/admin/b2b/companies/${c.id}/addresses`, {
        method: "POST",
        status: 201,
        body: { ...address, kind: "shipping", label: "Delivery" },
      })
    ).address;
    return { ...c, shipping };
  }
  const a = await company("A"),
    b = await company("B");
  const secondShipping = (
    await api(`/admin/b2b/companies/${a.id}/addresses`, {
      method: "POST",
      status: 201,
      body: {
        ...address,
        address_1: "2 Synthetic Draft Street",
        kind: "shipping",
        label: "Second delivery",
      },
    })
  ).address;
  for (const [c, amount] of [
    [a, 80],
    [b, 65],
  ]) {
    const list = (
      await api("/admin/price-lists", {
        method: "POST",
        body: {
          title: `Draft ${c.id} ${stamp}`,
          description: "Isolated draft proof",
          type: "override",
          status: "active",
          rules: {
            company_id: [c.id],
            sales_channel_id: [fixture.sales_channel_id],
          },
          prices: [{ variant_id: variant, currency_code: "eur", amount }],
        },
      })
    ).price_list;
    created.priceLists.push(list.id);
  }
  const promotion = (
    await api("/admin/promotions", {
      method: "POST",
      body: {
        code: `DRAFTA${stamp.toUpperCase()}`,
        type: "standard",
        status: "active",
        is_automatic: false,
        rules: [{ attribute: "company_id", operator: "in", values: [a.id] }],
        application_method: {
          type: "percentage",
          target_type: "items",
          allocation: "across",
          value: 10,
        },
      },
    })
  ).promotion;
  created.promotions.push(promotion.id);
  const createInput = (c) => ({
    company_id: c.id,
    region_id: fixture.region_id,
    sales_channel_id: fixture.sales_channel_id,
  });
  async function create(c, extra = {}) {
    const draft = (
      await api(draftRoot, {
        method: "POST",
        status: 201,
        body: { ...createInput(c), ...extra },
      })
    ).draft_order;
    created.drafts.push(draft.id);
    return draft;
  }
  const aDraft = await create(a);
  assert.equal(aDraft.status, "draft");
  assert.equal(aDraft.b2b_context.company_id, a.id);
  assert.equal(aDraft.b2b_context.customer_id, null);
  assert.equal(aDraft.b2b_context.placed_by_actor_type, "user");
  assert.ok(aDraft.b2b_context.placed_by_actor_id);
  assert.equal(aDraft.shipping_address.address_1, address.address_1);
  const originalContext = aDraft.b2b_context;
  assertions.push(
    "Native empty merchant draft has Company addresses, merchant attribution and no fake Customer",
  );
  await api(draftRoot, {
    method: "POST",
    status: 400,
    body: {
      ...createInput(a),
      metadata: { b2b_context: { company_id: b.id } },
    },
  });
  await api(`${draftRoot}/${aDraft.id}`, {
    method: "POST",
    status: 400,
    body: { customer_id: "forged" },
  });
  await api(`${draftRoot}/${aDraft.id}`, {
    method: "POST",
    status: 400,
    body: { shipping_address_id: b.shipping.id },
  });
  const updated = (
    await api(`${draftRoot}/${aDraft.id}`, {
      method: "POST",
      body: { shipping_address_id: secondShipping.id, locale: "fr-FR" },
    })
  ).draft_order;
  assert.equal(updated.shipping_address.address_1, "2 Synthetic Draft Street");
  assert.deepEqual(updated.b2b_context, originalContext);
  assertions.push(
    "Draft update accepts Company shipping IDs, rejects cross-Company address and preserves original provenance",
  );
  const path = `${draftRoot}/${aDraft.id}`;
  await api(`${path}/edit`, { method: "POST", body: {} });
  let preview = (
    await api(`${path}/edit/items`, {
      method: "POST",
      body: { items: [{ variant_id: variant, quantity: 1 }] },
    })
  ).draft_order_preview;
  close(preview.items.find((i) => i.variant_id === variant).unit_price, 80);
  await api(`${path}/edit/shipping-methods`, {
    method: "POST",
    body: { shipping_option_id: fixture.shipping_option_id },
  });
  preview = (
    await api(`${path}/edit/promotions`, {
      method: "POST",
      body: { promo_codes: [promotion.code] },
    })
  ).draft_order_preview;
  assert.ok(Number(preview.discount_total) > 0);
  await api(`${path}/edit/request`, { method: "POST", body: {} });
  await api(`${path}/edit/confirm`, { method: "POST", body: {} });
  let current = (await api(path)).draft_order;
  close(current.items[0].unit_price, 80);
  assert.ok(Number(current.discount_total) > 0);
  assert.equal(current.shipping_methods.length, 1);
  assert.deepEqual(current.b2b_context, originalContext);
  assertions.push(
    "Native edit begin/add items/shipping/promotion/request/confirm uses channel-specific Company price and promotion context",
  );
  await api(`${path}/edit`, { method: "POST", body: {} });
  preview = (
    await api(`${path}/edit/items/item/${current.items[0].id}`, {
      method: "POST",
      body: { quantity: 2, unit_price: 72 },
    })
  ).draft_order_preview;
  close(preview.items.find((i) => i.id === current.items[0].id).unit_price, 72);
  await api(`${path}/edit/promotions`, {
    method: "DELETE",
    body: { promo_codes: [promotion.code] },
  });
  await api(`${path}/edit/confirm`, { method: "POST", body: {} });
  current = (await api(path)).draft_order;
  close(current.items[0].unit_price, 72);
  close(current.items[0].quantity, 2);
  close(current.discount_total, 0);
  assertions.push(
    "Merchant explicit native price/quantity edits and promotion removal are preserved",
  );
  await api(`${path}/edit`, { method: "POST", body: {} });
  await api(`${path}/edit/items`, {
    method: "POST",
    body: {
      items: [{ title: "Temporary merchant line", quantity: 1, unit_price: 7 }],
    },
  });
  await api(`${path}/edit`, { method: "DELETE" });
  assert.equal(
    (await api(path)).draft_order.items.length,
    current.items.length,
  );
  assertions.push("Native edit cancellation rolls back pending custom items");
  // Exercise action IDs separately from persisted item/method IDs using an owned draft.
  const actionDraft = await create(a, {
    items: [{ variant_id: variant, quantity: 1 }],
  });
  const actionPath = `${draftRoot}/${actionDraft.id}`;
  async function pendingActions() {
    const changes = (await api(`/admin/b2b/orders/${actionDraft.id}/changes`))
      .order_changes;
    const pending = changes.filter((change) =>
      ["pending", "requested"].includes(change.status),
    );
    assert.equal(pending.length, 1, "Exactly one native draft edit is pending");
    return pending[0].actions;
  }
  await api(`${actionPath}/edit`, { method: "POST", body: {} });
  preview = (
    await api(`${actionPath}/edit/items`, {
      method: "POST",
      body: {
        items: [{ title: "Pending action line", quantity: 1, unit_price: 7 }],
      },
    })
  ).draft_order_preview;
  close(preview.item_subtotal, 87);
  const addedItemAction = (await pendingActions()).find(
    (action) => action.action === "ITEM_ADD",
  );
  assert.ok(addedItemAction?.id, "Pending custom item has a native action ID");
  preview = (
    await api(`${actionPath}/edit/items/${addedItemAction.id}`, {
      method: "POST",
      body: {
        quantity: 3,
        unit_price: 9,
        internal_note: "Updated pending action",
      },
    })
  ).draft_order_preview;
  const pendingLine = preview.items.find(
    (item) => item.title === "Pending action line",
  );
  close(pendingLine.quantity, 3);
  close(pendingLine.unit_price, 9);
  close(preview.item_subtotal, 107);
  const updatedItemAction = (await pendingActions()).find(
    (action) => action.id === addedItemAction.id,
  );
  close(updatedItemAction.details.quantity, 3);
  close(updatedItemAction.details.unit_price, 9);
  assert.equal(updatedItemAction.internal_note, "Updated pending action");
  draftActionProof.push({
    operation: "POST edit/items/{action_id}",
    action_id: addedItemAction.id,
    quantity: 3,
    unit_price: 9,
    item_subtotal: Number(preview.item_subtotal),
  });
  preview = (
    await api(`${actionPath}/edit/items/${addedItemAction.id}`, {
      method: "DELETE",
    })
  ).draft_order_preview;
  assert.equal(
    preview.items.some((item) => item.title === "Pending action line"),
    false,
  );
  close(preview.item_subtotal, 80);
  assert.equal(
    (await pendingActions()).some((action) => action.id === addedItemAction.id),
    false,
  );
  draftActionProof.push({
    operation: "DELETE edit/items/{action_id}",
    removed_action_id: addedItemAction.id,
    item_subtotal: Number(preview.item_subtotal),
  });
  assertions.push(
    "Native pending item action update changes quantity/price/amount; deletion removes the action and line and restores subtotal",
  );
  await api(`${actionPath}/edit`, { method: "DELETE" });

  await api(`${actionPath}/edit`, { method: "POST", body: {} });
  preview = (
    await api(`${actionPath}/edit/shipping-methods`, {
      method: "POST",
      body: {
        shipping_option_id: fixture.shipping_option_id,
        custom_amount: 11,
      },
    })
  ).draft_order_preview;
  close(preview.shipping_subtotal, 11);
  const shippingAction = (await pendingActions()).find(
    (action) => action.action === "SHIPPING_ADD",
  );
  assert.ok(
    shippingAction?.id,
    "Pending shipping method has a native action ID",
  );
  preview = (
    await api(`${actionPath}/edit/shipping-methods/${shippingAction.id}`, {
      method: "POST",
      body: {
        shipping_option_id: fixture.shipping_option_id,
        custom_amount: 13,
        internal_note: "Updated pending shipping",
      },
    })
  ).draft_order_preview;
  close(preview.shipping_subtotal, 13);
  close(preview.shipping_methods[0].amount, 13);
  const updatedShippingAction = (await pendingActions()).find(
    (action) => action.id === shippingAction.id,
  );
  close(updatedShippingAction.amount, 13);
  assert.equal(updatedShippingAction.internal_note, "Updated pending shipping");
  draftActionProof.push({
    operation: "POST edit/shipping-methods/{action_id}",
    action_id: shippingAction.id,
    amount: Number(preview.shipping_methods[0].amount),
    shipping_subtotal: Number(preview.shipping_subtotal),
  });
  preview = (
    await api(`${actionPath}/edit/shipping-methods/${shippingAction.id}`, {
      method: "DELETE",
    })
  ).draft_order_preview;
  close(preview.shipping_subtotal, 0);
  assert.equal(preview.shipping_methods.length, 0);
  assert.equal(
    (await pendingActions()).some((action) => action.id === shippingAction.id),
    false,
  );
  draftActionProof.push({
    operation: "DELETE edit/shipping-methods/{action_id}",
    removed_action_id: shippingAction.id,
    shipping_subtotal: Number(preview.shipping_subtotal),
  });
  assertions.push(
    "Native pending shipping action update changes amount; deletion removes its action/method and restores zero shipping subtotal",
  );
  await api(`${actionPath}/edit/shipping-methods`, {
    method: "POST",
    body: { shipping_option_id: fixture.shipping_option_id, custom_amount: 17 },
  });
  await api(`${actionPath}/edit/confirm`, { method: "POST", body: {} });
  let methodDraft = (await api(actionPath)).draft_order;
  const methodId = methodDraft.shipping_methods[0].id;
  close(methodDraft.shipping_methods[0].amount, 17);
  await api(`${actionPath}/edit`, { method: "POST", body: {} });
  preview = (
    await api(`${actionPath}/edit/shipping-methods/method/${methodId}`, {
      method: "POST",
      body: {
        shipping_option_id: fixture.shipping_option_id,
        custom_amount: 19,
        internal_note: "Update persisted shipping",
      },
    })
  ).draft_order_preview;
  close(preview.shipping_subtotal, 19);
  close(
    preview.shipping_methods.find((method) => method.id === methodId).amount,
    19,
  );
  const methodUpdate = (await pendingActions()).find(
    (action) =>
      action.action === "SHIPPING_UPDATE" && action.reference_id === methodId,
  );
  assert.ok(methodUpdate?.id);
  close(methodUpdate.details.old_amount, 17);
  close(methodUpdate.details.new_amount, 19);
  await api(`${actionPath}/edit/confirm`, { method: "POST", body: {} });
  methodDraft = (await api(actionPath)).draft_order;
  close(
    methodDraft.shipping_methods.find((method) => method.id === methodId)
      .amount,
    19,
  );
  draftActionProof.push({
    operation: "POST edit/shipping-methods/method/{method_id}",
    method_id: methodId,
    action_id: methodUpdate.id,
    old_amount: 17,
    confirmed_amount: 19,
  });
  await api(`${actionPath}/edit`, { method: "POST", body: {} });
  preview = (
    await api(`${actionPath}/edit/shipping-methods/method/${methodId}`, {
      method: "DELETE",
    })
  ).draft_order_preview;
  close(preview.shipping_subtotal, 0);
  assert.equal(
    preview.shipping_methods.some((method) => method.id === methodId),
    false,
  );
  const methodRemoval = (await pendingActions()).find(
    (action) =>
      action.action === "SHIPPING_REMOVE" && action.reference_id === methodId,
  );
  assert.ok(
    methodRemoval?.id,
    "Existing method deletion creates a native pending removal action",
  );
  await api(`${actionPath}/edit/confirm`, { method: "POST", body: {} });
  methodDraft = (await api(actionPath)).draft_order;
  assert.equal(methodDraft.shipping_methods.length, 0);
  close(methodDraft.shipping_subtotal, 0);
  assert.deepEqual(methodDraft.b2b_context, actionDraft.b2b_context);
  draftActionProof.push({
    operation: "DELETE edit/shipping-methods/method/{method_id}",
    method_id: methodId,
    action_id: methodRemoval.id,
    confirmed_shipping_subtotal: 0,
  });
  assertions.push(
    "Native persisted shipping method update/removal creates auditable pending actions, confirms amounts/removal and preserves Company attribution",
  );
  await api(actionPath, { method: "DELETE" });
  created.drafts = created.drafts.filter((id) => id !== actionDraft.id);

  const bDraft = await create(b, {
    items: [{ variant_id: variant, quantity: 1 }],
    promo_codes: [promotion.code],
  });
  close(bDraft.items[0].unit_price, 65);
  close(bDraft.discount_total, 0);
  const personal = (
    await api("/admin/draft-orders", {
      method: "POST",
      body: {
        region_id: fixture.region_id,
        sales_channel_id: fixture.sales_channel_id,
        items: [{ variant_id: variant, quantity: 1 }],
        shipping_address: address,
        billing_address: address,
      },
    })
  ).draft_order;
  created.personalDraft = personal.id;
  close(personal.items[0].unit_price, 100);
  await api(`${draftRoot}/${personal.id}`, { status: 404 });
  await api(`${draftRoot}/${personal.id}/edit`, {
    method: "POST",
    body: {},
    status: 404,
  });
  await api(`${draftRoot}/${personal.id}`, { method: "DELETE", status: 404 });
  const b2cList = await api(
    `/admin/draft-orders?limit=100&id[]=${aDraft.id}&id[]=${bDraft.id}&id[]=${personal.id}`,
  );
  assert.deepEqual(
    b2cList.draft_orders.map((d) => d.id),
    [personal.id],
    "The native draft list keeps personal drafts; Company drafts use the B2B endpoint",
  );
  const own = await api(`${draftRoot}?company_id=${a.id}&limit=100`);
  assert.deepEqual(
    own.draft_orders.map((d) => d.id),
    [aDraft.id],
  );
  assertions.push(
    "Native B2C draft price and actions stay intact; native/B2B draft lists and Company selection are isolated",
  );
  const convertedOrder = (
    await api(`${path}/convert-to-order`, { method: "POST", body: {} })
  ).order;
  converted = aDraft.id;
  assert.equal(convertedOrder.id, aDraft.id);
  await api(path, { status: 404 });
  const placed = (await api(`/admin/b2b/orders/${aDraft.id}`)).order;
  assert.equal(placed.id, aDraft.id);
  assert.deepEqual(placed.b2b_context, originalContext);
  assert.notEqual(placed.status, "draft");
  assert.equal((await api(`${draftRoot}?company_id=${a.id}`)).count, 0);
  assert.ok(
    (await api(`/admin/b2b/orders?company_id=${a.id}`)).orders.some(
      (o) => o.id === aDraft.id,
    ),
  );
  assert.equal((await api(`/admin/orders?id[]=${aDraft.id}`)).count, 0);
  assertions.push(
    "Native conversion retains the same Order and OrderContext IDs/snapshot, moves Company draft into B2B Orders and excludes it from B2C Orders",
  );
  await api(`${draftRoot}/${bDraft.id}`, { method: "DELETE" });
  created.drafts = created.drafts.filter((id) => id !== bDraft.id);
  await api(`${draftRoot}/${bDraft.id}`, { status: 404 });
  assertions.push(
    "Native delete removes Company draft through the B2B boundary",
  );
  // Independent tracked-stock fixtures: required_quantity=2 makes reservation math observable.
  const stockChannel = (
    await api("/admin/sales-channels", {
      method: "POST",
      status: [200, 201],
      body: { name: `Draft stock channel ${stamp}` },
    })
  ).sales_channel;
  created.stockChannel = stockChannel.id;
  const stockLocation = (
    await api("/admin/stock-locations", {
      method: "POST",
      status: [200, 201],
      body: { name: `Draft stock location ${stamp}` },
    })
  ).stock_location;
  created.stockLocation = stockLocation.id;
  await api(`/admin/stock-locations/${stockLocation.id}/sales-channels`, {
    method: "POST",
    body: { add: [stockChannel.id] },
  });
  const inventoryItem = (
    await api("/admin/inventory-items", {
      method: "POST",
      status: [200, 201],
      body: { title: `Draft stock ${stamp}`, sku: `draft-stock-${stamp}` },
    })
  ).inventory_item;
  created.inventoryItem = inventoryItem.id;
  const levelPath = `/admin/inventory-items/${inventoryItem.id}/location-levels`;
  await api(levelPath, {
    method: "POST",
    body: { location_id: stockLocation.id, stocked_quantity: 6 },
  });
  created.inventoryLevel = true;
  const trackedProduct = (
    await api("/admin/products", {
      method: "POST",
      status: [200, 201],
      body: {
        title: `Tracked draft ${stamp}`,
        handle: `tracked-draft-${stamp}`,
        status: "published",
        shipping_profile_id: source.shipping_profile_id,
        sales_channels: [{ id: stockChannel.id }],
        options: [{ title: "Pack", values: ["Two units"] }],
        variants: [
          {
            title: "Two units",
            options: { Pack: "Two units" },
            manage_inventory: true,
            allow_backorder: false,
            inventory_items: [
              { inventory_item_id: inventoryItem.id, required_quantity: 2 },
            ],
            prices: [{ currency_code: "eur", amount: 30 }],
          },
        ],
      },
    })
  ).product;
  created.trackedProduct = trackedProduct.id;
  const trackedVariant = trackedProduct.variants[0].id;
  async function stockState(stage) {
    const levels = (await api(levelPath)).inventory_levels;
    assert.equal(
      levels.length,
      1,
      "Tracked fixture has exactly its own stock location",
    );
    const level = levels[0];
    assert.equal(level.location_id, stockLocation.id);
    // Every fixture reservation is on a Company order line: the B2B route
    // lists them and the native route, kept for personal lines, lists none.
    const query = `inventory_item_id=${inventoryItem.id}&limit=100`;
    const reservations = await api(`/admin/b2b/reservations?${query}`);
    assert.equal(reservations.count, reservations.reservations.length);
    assert.equal((await api(`/admin/reservations?${query}`)).count, 0);
    inventoryProof.push({
      stage,
      inventory_item_id: inventoryItem.id,
      location_id: stockLocation.id,
      stocked_quantity: Number(level.stocked_quantity),
      reserved_quantity: Number(level.reserved_quantity),
      available_quantity: Number(level.available_quantity),
      reservations: reservations.reservations.map((r) => ({
        id: r.id,
        quantity: Number(r.quantity),
        line_item_id: r.line_item_id,
        location_id: r.location_id,
        inventory_item_id: r.inventory_item_id,
      })),
    });
    return { level, reservations: reservations.reservations };
  }
  let stock = await stockState("before draft creation");
  close(stock.level.reserved_quantity, 0);
  close(stock.level.available_quantity, 6);
  assert.equal(stock.reservations.length, 0);
  const trackedDraft = await create(a, {
    sales_channel_id: stockChannel.id,
    items: [{ variant_id: trackedVariant, quantity: 1 }],
  });
  const trackedPath = `${draftRoot}/${trackedDraft.id}`;
  const trackedContext = trackedDraft.b2b_context;
  stock = await stockState("tracked draft created");
  close(stock.level.reserved_quantity, 0);
  close(stock.level.available_quantity, 6);
  assert.equal(stock.reservations.length, 0);
  await api(`${trackedPath}/edit`, { method: "POST", body: {} });
  await api(`${trackedPath}/edit/items/item/${trackedDraft.items[0].id}`, {
    method: "POST",
    body: { quantity: 3 },
  });
  stock = await stockState("tracked edit pending");
  close(stock.level.reserved_quantity, 0);
  assert.equal(stock.reservations.length, 0);
  await api(`${trackedPath}/edit/confirm`, { method: "POST", body: {} });
  const trackedConfirmed = (await api(trackedPath)).draft_order;
  close(trackedConfirmed.items[0].quantity, 3);
  stock = await stockState("tracked edit confirmed before conversion");
  close(stock.level.reserved_quantity, 0);
  close(stock.level.available_quantity, 6);
  assert.equal(stock.reservations.length, 0);
  assertions.push(
    "Tracked native Draft creation, pending item edit and confirmed edit reserve no inventory before conversion",
  );
  const blockedDraft = await create(a, {
    sales_channel_id: stockChannel.id,
    items: [{ variant_id: trackedVariant, quantity: 1 }],
  });
  const trackedConverted = (
    await api(`${trackedPath}/convert-to-order`, { method: "POST", body: {} })
  ).order;
  created.managedConverted.push(trackedDraft.id);
  assert.equal(trackedConverted.id, trackedDraft.id);
  const trackedOrder = (await api(`/admin/b2b/orders/${trackedDraft.id}`))
    .order;
  assert.deepEqual(trackedOrder.b2b_context, trackedContext);
  stock = await stockState("tracked draft converted");
  close(stock.level.stocked_quantity, 6);
  close(stock.level.reserved_quantity, 6);
  close(stock.level.available_quantity, 0);
  assert.equal(stock.reservations.length, 1);
  const reservation = stock.reservations[0];
  assert.equal(reservation.line_item_id, trackedOrder.items[0].id);
  assert.equal(reservation.inventory_item_id, inventoryItem.id);
  assert.equal(reservation.location_id, stockLocation.id);
  close(reservation.quantity, 6);
  assertions.push(
    "Tracked conversion preserves Order/OrderContext IDs and reserves edited quantity3 × required_quantity2 on its channel-linked stock location",
  );
  const blockedPath = `${draftRoot}/${blockedDraft.id}`;
  const denied = await api(`${blockedPath}/convert-to-order`, {
    method: "POST",
    body: {},
    status: [400, 409],
  });
  assert.match(
    denied.message,
    /inventory|stock|reserv|available/i,
    "Conversion must fail for native inventory availability",
  );
  const stillDraft = (await api(blockedPath)).draft_order;
  assert.equal(stillDraft.status, "draft");
  assert.equal(stillDraft.is_draft_order, true);
  assert.deepEqual(stillDraft.b2b_context, blockedDraft.b2b_context);
  stock = await stockState("insufficient stock conversion rejected");
  close(stock.level.reserved_quantity, 6);
  close(stock.level.available_quantity, 0);
  assert.equal(stock.reservations.length, 1);
  assert.equal(stock.reservations[0].id, reservation.id);
  inventoryProof.push({
    stage: "native insufficient stock error",
    type: denied.type,
    message: denied.message,
    draft_order_id: blockedDraft.id,
  });
  assertions.push(
    "Insufficient available stock blocks native conversion and leaves the second draft/context and existing reservations unchanged",
  );
  await api(blockedPath, { method: "DELETE" });
  created.drafts = created.drafts.filter((id) => id !== blockedDraft.id);
  await api(`/admin/b2b/orders/${trackedDraft.id}/cancel`, {
    method: "POST",
    body: {},
  });
  created.managedConverted = created.managedConverted.filter(
    (id) => id !== trackedDraft.id,
  );
  created.drafts = created.drafts.filter((id) => id !== trackedDraft.id);
  stock = await stockState("tracked converted order canceled");
  close(stock.level.reserved_quantity, 0);
  close(stock.level.available_quantity, 6);
  assert.equal(stock.reservations.length, 0);
  assertions.push(
    "Native cancellation releases all tracked reservations before fixture cleanup",
  );
} catch (error) {
  failure = { name: error.name, message: error.message };
  throw error;
} finally {
  const cleanup = async (name, action) => {
    try {
      await action();
    } catch (error) {
      cleanupErrors.push({ name, message: error.message });
    }
  };
  for (const id of created.drafts.filter(
    (id) => id !== converted && !created.managedConverted.includes(id),
  ))
    await cleanup(`draft ${id}`, () =>
      api(`${draftRoot}/${id}`, { method: "DELETE", status: [200, 404] }),
    );
  if (created.personalDraft)
    await cleanup("personal draft", () =>
      api(`/admin/draft-orders/${created.personalDraft}`, {
        method: "DELETE",
        status: [200, 404],
      }),
    );
  if (converted)
    await cleanup("converted synthetic order", () =>
      api(`/admin/b2b/orders/${converted}/cancel`, { method: "POST", body: {} }),
    );
  for (const id of created.managedConverted)
    await cleanup(`tracked converted order ${id}`, () =>
      api(`/admin/b2b/orders/${id}/cancel`, { method: "POST", body: {} }),
    );
  if (created.inventoryLevel)
    await cleanup("tracked inventory level", async () => {
      const level = `/admin/inventory-items/${created.inventoryItem}/location-levels/${created.stockLocation}`;
      await api(level, { method: "POST", body: { stocked_quantity: 0 } });
      await api(level, { method: "DELETE" });
    });
  if (created.trackedProduct)
    await cleanup("tracked product", () =>
      api(`/admin/products/${created.trackedProduct}`, { method: "DELETE" }),
    );
  if (created.inventoryItem)
    await cleanup("tracked inventory item", () =>
      api(`/admin/inventory-items/${created.inventoryItem}`, {
        method: "DELETE",
        status: [200, 404],
      }),
    );
  if (created.stockLocation)
    await cleanup("tracked stock location", () =>
      api(`/admin/stock-locations/${created.stockLocation}`, {
        method: "DELETE",
      }),
    );
  if (created.stockChannel)
    await cleanup("tracked sales channel", () =>
      api(`/admin/sales-channels/${created.stockChannel}`, {
        method: "DELETE",
      }),
    );
  for (const id of created.promotions)
    await cleanup(`promotion ${id}`, () =>
      api(`/admin/promotions/${id}`, { method: "DELETE" }),
    );
  for (const id of created.priceLists)
    await cleanup(`price list ${id}`, () =>
      api(`/admin/price-lists/${id}`, { method: "DELETE" }),
    );
  if (created.product)
    await cleanup("product", () =>
      api(`/admin/products/${created.product}`, { method: "DELETE" }),
    );
  for (const id of created.companies)
    await cleanup(`company ${id}`, () =>
      api(`/admin/b2b/companies/${id}`, {
        method: "POST",
        body: { status: "suspended" },
      }),
    );
  await mkdir("artifacts/b2b-core-v2", { recursive: true });
  await writeFile(
    "artifacts/b2b-core-v2/company-draft-parity.json",
    JSON.stringify(
      {
        result: failure || cleanupErrors.length ? "failed" : "passed",
        failure,
        checks: trace.length,
        assertions,
        draftActionProof,
        inventoryProof,
        created,
        cleanupErrors,
        trace,
        retained:
          "Synthetic canceled converted Order and suspended Companies retain immutable audit records; temporary drafts, personal draft, price lists, promotions and product are deleted.",
      },
      null,
      2,
    ),
  );
  if (!failure) assert.deepEqual(cleanupErrors, []);
  console.log(
    JSON.stringify({
      checks: trace.length,
      assertions: assertions.length,
      result: failure ? "failed" : "passed",
      cleanupErrors: cleanupErrors.length,
    }),
  );
}
