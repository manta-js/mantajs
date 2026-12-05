import assert from "node:assert/strict";
import { readFile, writeFile, mkdir } from "node:fs/promises";
const base = process.env.BACKEND_URL || "http://127.0.0.1:9102";
assert.match(base, /^http:\/\/(127\.0\.0\.1|localhost):9102$/);
const inventory = JSON.parse(
  await readFile("docs/b2b-guide/native-capabilities.json", "utf8"),
);
const stamp = Date.now().toString(36),
  name = "RemainingGuide " + stamp,
  trace = [],
  scenarios = [],
  cleanup = [],
  fixtures = {},
  unproven = [];
let token, key, customerToken, config;
function operation(method, path) {
  const p = path.split("?")[0];
  return (
    inventory.operations.find((o) => o.method === method && o.path === p) ||
    [...inventory.operations]
      .sort(
        (a, b) =>
          b.path.split("/").filter((x) => !x.includes("{")).length -
          a.path.split("/").filter((x) => !x.includes("{")).length,
      )
      .find(
        (o) =>
          o.method === method &&
          new RegExp("^" + o.path.replace(/\{[^}]+\}/g, "[^/]+") + "$").test(p),
      )
  );
}
async function api(
  path,
  { method = "GET", body, auth = token, expect = true, form } = {},
) {
  const r = await fetch(base + path, {
    method,
    headers: {
      ...(!form ? { "content-type": "application/json" } : {}),
      ...(auth ? { authorization: "Bearer " + auth } : {}),
      ...(key ? { "x-publishable-api-key": key } : {}),
    },
    ...(form
      ? { body: form }
      : body === undefined
        ? {}
        : { body: JSON.stringify(body) }),
  });
  const data = await r.json().catch(() => null),
    op = operation(method, path);
  trace.push({
    method,
    path: path.replace(/([?&]token=)[^&]+/, "$1[REDACTED]"),
    status: r.status,
    operationId: op?.id ?? null,
    positive: r.ok,
    ...(!r.ok ? { error: data } : { responseKeys: Object.keys(data || {}) }),
  });
  if (expect)
    assert.ok(r.ok, `${method} ${path}: ${r.status} ${JSON.stringify(data)}`);
  return data;
}
async function scenario(label, fn) {
  try {
    await fn();
    scenarios.push({ label, result: "passed" });
  } catch (e) {
    scenarios.push({ label, result: "failed", error: e.message });
    console.error(label, e.message);
  }
}
function subscribe(path, workflow) {
  const controller = new AbortController(),
    timeout = setTimeout(() => controller.abort(), 8000);
  const done = fetch(base + path, {
    headers: { authorization: "Bearer " + token, "x-publishable-api-key": key },
    signal: controller.signal,
  })
    .then(async (r) => {
      assert.equal(r.status, 200);
      assert.match(r.headers.get("content-type"), /text\/event-stream/);
      const reader = r.body.getReader(),
        first = await reader.read();
      const text = new TextDecoder().decode(first.value);
      assert.ok(
        text.includes(workflow),
        "SSE must contain actual workflow event",
      );
      trace.push({
        method: "GET",
        path,
        status: r.status,
        positive: true,
        operationId: operation("GET", path)?.id ?? null,
        responseKeys: ["event_type", "workflow_id", "transaction_id"],
      });
      await reader.cancel();
    })
    .finally(() => {
      clearTimeout(timeout);
      controller.abort();
    });
  // Attach a rejection handler immediately while the caller triggers the event.
  done.catch(() => {});
  return done;
}
const addr = {
  first_name: "Remaining",
  last_name: "Guide",
  address_1: "3 Synthetic Street",
  city: "Paris",
  postal_code: "75001",
  country_code: "fr",
};
try {
  config = await api("/demo/config", { auth: null });
  assert.equal(config.core_demo, true);
  key = config.publishable_key;
  token = (
    await api("/auth/user/emailpass", {
      method: "POST",
      auth: null,
      body: { email: "demo-admin@example.test", password: "DemoAdmin!2026" },
    })
  ).token;
  await scenario(
    "Native Store update preserves all configured business values",
    async () => {
      const fields =
        "id,name,default_sales_channel_id,default_region_id,default_location_id,metadata,*supported_currencies";
      const store = (await api("/admin/stores?fields=" + fields)).stores[0];
      assert.ok(store?.id && typeof store.name === "string");
      fixtures.store = store.id;
      const snapshot = (s) => ({
        id: s.id,
        name: s.name,
        default_sales_channel_id: s.default_sales_channel_id,
        default_region_id: s.default_region_id,
        default_location_id: s.default_location_id,
        metadata: s.metadata,
        supported_currencies: s.supported_currencies
          .map((c) => ({
            currency_code: c.currency_code,
            is_default: c.is_default,
            is_tax_inclusive: c.is_tax_inclusive,
          }))
          .sort((a, b) => a.currency_code.localeCompare(b.currency_code)),
      });
      const before = snapshot(store);
      const result = await api(`/admin/stores/${store.id}?fields=${fields}`, {
        method: "POST",
        body: { name: store.name },
      });
      assert.deepEqual(snapshot(result.store), before);
      const after = (await api(`/admin/stores/${store.id}?fields=${fields}`))
        .store;
      assert.deepEqual(snapshot(after), before);
    },
  );
  await scenario(
    "Search operations require a separately declared disposable public index",
    async () => {
      const indexes = await api("/admin/search-indexes");
      fixtures.searchIndexes = (indexes.search_indexes || []).map(
        (i) => i.name || i.id,
      );
      for (const operation of [
        "DELETE /admin/search-indexes/{id}",
        "POST /admin/search-indexes/{id}/reindex",
        "POST /store/search",
      ])
        unproven.push({
          operation,
          reason:
            "Only private b2b_company is declared in this app. Positive proof needs a disposable defineSearchIndex fixture registered at startup and explicit configureStoreSearch allowlist for that fixture; neither exposing nor deleting the Company index is authorized.",
        });
    },
  );
  await scenario(
    "Own Customer CRUD/address/group membership through native identity APIs",
    async () => {
      const email = `remaining-${stamp}@example.test`,
        password = "SyntheticGuide!2026";
      customerToken = (
        await api("/auth/customer/emailpass/register", {
          method: "POST",
          auth: null,
          body: { email, password },
        })
      ).token;
      let customer = (
        await api("/store/customers", {
          method: "POST",
          auth: customerToken,
          body: { email, first_name: "Remaining", last_name: "Guide" },
        })
      ).customer;
      fixtures.customer = customer.id;
      cleanup.push(() =>
        api(`/admin/customers/${customer.id}`, { method: "DELETE" }),
      );
      customerToken = (
        await api("/auth/customer/emailpass", {
          method: "POST",
          auth: null,
          body: { email, password },
        })
      ).token;
      customer = (
        await api("/store/customers/me", {
          method: "POST",
          auth: customerToken,
          body: { first_name: "Revised", phone: "0100000000" },
        })
      ).customer;
      assert.equal(customer.first_name, "Revised");
      let addresses = (
        await api("/store/customers/me/addresses", {
          method: "POST",
          auth: customerToken,
          body: { ...addr, address_name: name },
        })
      ).customer.addresses;
      let a = addresses.find((x) => x.address_name === name);
      assert.ok(a?.id);
      let r = await api(`/store/customers/me/addresses/${a.id}`, {
        auth: customerToken,
      });
      assert.equal(r.address.id, a.id);
      r = await api(`/store/customers/me/addresses/${a.id}`, {
        method: "POST",
        auth: customerToken,
        body: { city: "Lyon" },
      });
      assert.equal(
        r.customer.addresses.find((x) => x.id === a.id).city,
        "Lyon",
      );
      await api(`/store/customers/me/addresses/${a.id}`, {
        method: "DELETE",
        auth: customerToken,
      });
      let group = (
        await api("/admin/customer-groups", { method: "POST", body: { name } })
      ).customer_group;
      fixtures.group = group.id;
      cleanup.push(() =>
        api(`/admin/customer-groups/${group.id}`, { method: "DELETE" }),
      );
      await api(`/admin/customers/${customer.id}/customer-groups`, {
        method: "POST",
        body: { add: [group.id] },
      });
      let stored = (
        await api(`/admin/customers/${customer.id}?fields=id,*groups`)
      ).customer;
      assert.ok(stored.groups.some((x) => x.id === group.id));
      await api(`/admin/customers/${customer.id}/customer-groups`, {
        method: "POST",
        body: { remove: [group.id] },
      });
    },
  );
  await scenario(
    "Own invite resend/accept and merchant profile/authentication lifecycle",
    async () => {
      const email = `remaining-user-${stamp}@example.test`,
        password = "SyntheticMerchant!2026";
      let invite = (
        await api("/admin/invites", {
          method: "POST",
          body: { email, metadata: { remaining: stamp } },
        })
      ).invite;
      fixtures.invite = invite.id;
      cleanup.push(() =>
        api(`/admin/invites/${invite.id}`, { method: "DELETE" }),
      );
      invite = (await api(`/admin/invites/${invite.id}`)).invite;
      assert.equal(invite.email, email);
      invite = (
        await api(`/admin/invites/${invite.id}/resend`, {
          method: "POST",
          body: {},
        })
      ).invite;
      assert.ok(invite.token);
      const auth = (
        await api("/auth/user/emailpass/register", {
          method: "POST",
          auth: null,
          body: { email, password },
        })
      ).token;
      const user = (
        await api(
          "/admin/invites/accept?token=" + encodeURIComponent(invite.token),
          {
            method: "POST",
            auth,
            body: { email, first_name: "Remaining", last_name: "Guide" },
          },
        )
      ).user;
      assert.equal(user.email, email);
      fixtures.user = user.id;
      cleanup.push(() => api(`/admin/users/${user.id}`, { method: "DELETE" }));
      await api(`/admin/users/${user.id}`, {
        method: "POST",
        body: { first_name: "Revised" },
      });
      const providers = await api(`/admin/users/${user.id}/auth-providers`);
      assert.ok(providers);
      const reset = await api(`/admin/users/${user.id}/reset-password`, {
        method: "POST",
        body: {},
      });
      assert.ok(reset.token);
      // UI settings belong to this synthetic User, never the root merchant.
      const ownToken = (
        await api("/auth/user/emailpass", {
          method: "POST",
          auth: null,
          body: { email, password },
        })
      ).token;
      const zone = "remaining-guide-" + stamp;
      await api(`/admin/layouts/${zone}/configuration`, { auth: ownToken });
      const result = await api(`/admin/layouts/${zone}/configuration`, {
        method: "POST",
        auth: ownToken,
        body: {
          is_default: false,
          configuration: {
            widgets: {
              "guide-widget": { hidden: true, section: "after", order: 1 },
            },
          },
        },
      });
      assert.equal(
        result.personal_configuration.configuration.widgets["guide-widget"]
          .hidden,
        true,
      );
      await api(`/admin/layouts/${zone}/configuration`, {
        method: "DELETE",
        auth: ownToken,
      });
    },
  );
  await scenario(
    "Own product image associations and inventory item batch",
    async () => {
      const product = (
        await api("/admin/products", {
          method: "POST",
          body: {
            title: name,
            handle: "remaining-" + stamp,
            status: "published",
            shipping_profile_id: config.shipping_profile_id,
            options: [{ title: "Style", values: ["One"] }],
            images: [
              { url: "https://example.test/remaining-" + stamp + ".png" },
            ],
            sales_channels: [{ id: config.sales_channel_id }],
            variants: [
              {
                title: "One",
                sku: "remaining-" + stamp,
                manage_inventory: false,
                options: { Style: "One" },
                prices: [{ currency_code: "eur", amount: 25 }],
              },
            ],
          },
        })
      ).product;
      fixtures.product = product.id;
      fixtures.variant = product.variants[0].id;
      fixtures.image = product.images[0].id;
      cleanup.push(() =>
        api(`/admin/products/${product.id}`, { method: "DELETE" }),
      );
      const variant = product.variants[0],
        image = product.images[0];
      await api(
        `/admin/products/${product.id}/images/${image.id}/variants/batch`,
        { method: "POST", body: { add: [variant.id] } },
      );
      await api(
        `/admin/products/${product.id}/variants/${variant.id}/images/batch`,
        { method: "POST", body: { remove: [image.id] } },
      );
      const inv = (
        await api("/admin/inventory-items", {
          method: "POST",
          body: { sku: "remaining-inv-" + stamp, title: name },
        })
      ).inventory_item;
      cleanup.push(() =>
        api(`/admin/inventory-items/${inv.id}`, { method: "DELETE" }),
      );
      await api(
        `/admin/products/${product.id}/variants/inventory-items/batch`,
        {
          method: "POST",
          body: {
            create: [
              {
                variant_id: variant.id,
                inventory_item_id: inv.id,
                required_quantity: 2,
              },
            ],
          },
        },
      );
      let v = (
        await api(
          `/admin/products/${product.id}/variants/${variant.id}?fields=id,*inventory_items`,
        )
      ).variant;
      assert.ok(v.inventory_items.some((i) => i.inventory_item_id === inv.id));
      await api(
        `/admin/products/${product.id}/variants/inventory-items/batch`,
        {
          method: "POST",
          body: {
            delete: [{ variant_id: variant.id, inventory_item_id: inv.id }],
          },
        },
      );
    },
  );
  await scenario(
    "Native personal cart read/update/line removal/promotion removal and shipping/session update",
    async () => {
      assert.ok(fixtures.variant && customerToken);
      let cart = (
        await api("/store/carts", {
          method: "POST",
          auth: customerToken,
          body: {
            region_id: config.region_id,
            sales_channel_id: config.sales_channel_id,
            shipping_address: addr,
            billing_address: addr,
          },
        })
      ).cart;
      fixtures.cart = cart.id;
      cart = (await api(`/store/carts/${cart.id}`, { auth: customerToken }))
        .cart;
      assert.equal(cart.sales_channel_id, config.sales_channel_id);
      cart = (
        await api(`/store/carts/${cart.id}`, {
          method: "POST",
          auth: customerToken,
          body: {
            email: `remaining-${stamp}@example.test`,
            metadata: { remaining: stamp },
          },
        })
      ).cart;
      assert.equal(cart.metadata.remaining, stamp);
      cart = (
        await api(`/store/carts/${cart.id}/line-items`, {
          method: "POST",
          auth: customerToken,
          body: { variant_id: fixtures.variant, quantity: 1 },
        })
      ).cart;
      const item = cart.items[0];
      await api(`/store/carts/${cart.id}/line-items/${item.id}`, {
        method: "DELETE",
        auth: customerToken,
      });
      await api(`/store/carts/${cart.id}/promotions`, {
        method: "DELETE",
        auth: customerToken,
        body: { promo_codes: [] },
      });
      cart = (
        await api(`/store/carts/${cart.id}/line-items`, {
          method: "POST",
          auth: customerToken,
          body: { variant_id: fixtures.variant, quantity: 1 },
        })
      ).cart;
      const shipping = (
        await api(`/store/shipping-options?cart_id=${cart.id}`, {
          auth: customerToken,
        })
      ).shipping_options;
      assert.ok(shipping.length);
      const calculation = await api(
        `/store/shipping-options/${shipping[0].id}/calculate`,
        {
          method: "POST",
          auth: customerToken,
          body: { cart_id: cart.id, data: {} },
          expect: false,
        },
      );
      if (!calculation?.shipping_option)
        unproven.push({
          operation: "POST /store/shipping-options/{id}/calculate",
          reason:
            "Native manual Fulfillment provider rejects price calculation; use returned flat-rate option amount, or configure a calculating provider.",
        });
      await api(`/store/carts/${cart.id}/shipping-methods`, {
        method: "POST",
        auth: customerToken,
        body: { option_id: shipping[0].id },
      });
      const collection = (
        await api("/store/payment-collections", {
          method: "POST",
          auth: customerToken,
          body: { cart_id: cart.id },
        })
      ).payment_collection;
      const sessionCollection = (
        await api(
          `/store/payment-collections/${collection.id}/payment-sessions`,
          {
            method: "POST",
            auth: customerToken,
            body: { provider_id: "pp_system_default" },
          },
        )
      ).payment_collection;
      const session = sessionCollection.payment_sessions[0];
      assert.ok(session.id);
      await api(
        `/store/payment-collections/${collection.id}/payment-sessions/${session.id}`,
        {
          method: "POST",
          auth: customerToken,
          body: { client_data: { remaining: stamp } },
        },
      );
      const order = (
        await api(`/store/carts/${cart.id}/complete`, {
          method: "POST",
          auth: customerToken,
          body: {},
        })
      ).order;
      assert.ok(order.id);
      fixtures.order = order.id;
      cleanup.push(() =>
        api(`/admin/orders/${order.id}/cancel`, { method: "POST", body: {} }),
      );
    },
  );
  await scenario(
    "Native Order administration and customer contact transfers",
    async () => {
      assert.ok(fixtures.order && fixtures.customer);
      let o = (
        await api(
          `/admin/orders/${fixtures.order}?fields=id,status,customer_id,*shipping_address`,
          {
            method: "POST",
            body: {
              metadata: { remaining: stamp },
              shipping_address: { ...addr, city: "Lyon" },
            },
          },
        )
      ).order;
      assert.equal(o.shipping_address.city, "Lyon");
      const items = await api(`/admin/orders/${o.id}/line-items`);
      assert.ok(
        items.order_items?.length ||
          items.items?.length ||
          items.order?.items?.length,
      );
      await api(`/admin/orders/${o.id}/shipping-options`);
      await api(`/admin/orders/${o.id}/credit-lines`, {
        method: "POST",
        body: {
          amount: 1,
          reference: "remaining-guide",
          reference_id: stamp,
          metadata: { remaining: stamp },
        },
      });
      // Transfer a customer order to a different own synthetic customer and cancel the proposal.
      const targetEmail = `remaining-target-${stamp}@example.test`,
        targetPassword = "SyntheticTransfer!2026";
      const targetAuth = (
        await api("/auth/customer/emailpass/register", {
          method: "POST",
          auth: null,
          body: { email: targetEmail, password: targetPassword },
        })
      ).token;
      const another = (
        await api("/store/customers", {
          method: "POST",
          auth: targetAuth,
          body: { email: targetEmail, first_name: "Transfer" },
        })
      ).customer;
      cleanup.push(() =>
        api(`/admin/customers/${another.id}`, { method: "DELETE" }),
      );
      await api(`/admin/orders/${o.id}/transfer`, {
        method: "POST",
        body: { customer_id: another.id },
      });
      await api(`/admin/orders/${o.id}/transfer/cancel`, {
        method: "POST",
        body: {},
      });
      o = (
        await api(
          `/admin/orders/${o.id}/transfer/guest?fields=id,status,customer_id,email`,
          {
            method: "POST",
            body: { email: `remaining-guest-${stamp}@example.test` },
          },
        )
      ).order;
      assert.ok(o.customer_id);
      fixtures.guest = o.customer_id;
      cleanup.push(() =>
        api(`/admin/customers/${fixtures.guest}`, { method: "DELETE" }),
      );
      const guest = (
        await api(
          `/admin/customers/${o.customer_id}?fields=id,email,has_account`,
        )
      ).customer;
      assert.equal(guest.email, `remaining-guest-${stamp}@example.test`);
      assert.equal(guest.has_account, false);
      o = (
        await api(`/admin/orders/${o.id}/complete`, {
          method: "POST",
          body: {},
        })
      ).order;
      assert.equal(o.status, "completed");
      o = (
        await api(`/admin/orders/${o.id}/archive`, { method: "POST", body: {} })
      ).order;
      assert.equal(o.status, "archived");
    },
  );
  await scenario(
    "Local upload retrieve/delete and provider presigned capability probe",
    async () => {
      const form = new FormData();
      form.append(
        "files",
        new Blob(["remaining guide synthetic file"], { type: "text/plain" }),
        "remaining-" + stamp + ".txt",
      );
      const files = (await api("/admin/uploads", { method: "POST", form }))
        .files;
      assert.ok(files[0]?.id);
      fixtures.file = files[0].id;
      cleanup.push(() =>
        api("/admin/uploads/" + files[0].id, { method: "DELETE" }),
      );
      const got = (await api("/admin/uploads/" + files[0].id)).file;
      assert.equal(got.id, files[0].id);
      const r = await api("/admin/uploads/presigned-urls", {
        method: "POST",
        body: {
          mime_type: "text/plain",
          originalname: "remaining-" + stamp + ".txt",
          size: 20,
          access: "private",
        },
        expect: false,
      });
      if (!r?.url)
        unproven.push({
          operation: "POST /admin/uploads/presigned-urls",
          reason:
            "Installed File provider does not supply presigned upload URLs; regular uploads are separately exercised.",
        });
    },
  );
  await scenario(
    "Filtered native exports create tracked execution transactions",
    async () => {
      for (const [family, query, body] of [
        ["products", `id=${fixtures.product}`, {}],
        ["customers", `id=${fixtures.customer}`, { format: "csv" }],
        ["inventory-items", "q=" + encodeURIComponent(name), {}],
        ["orders", `id=${fixtures.order}`, {}],
      ]) {
        const result = await api(`/admin/${family}/export?${query}`, {
          method: "POST",
          body,
        });
        assert.ok(result.transaction_id);
        fixtures[family + "Export"] = result.transaction_id;
      }
    },
  );
  await scenario(
    "Native product import uses native confirmation and produces retrievable products",
    async () => {
      const handle = "remaining-import-" + stamp;
      const csv = `Product Handle,Product Title,Product Status,Variant Title,Variant SKU,Variant Manage Inventory,Variant Option 1 Name,Variant Option 1 Value,Variant Price EUR\n${handle},Remaining Imported ${stamp},draft,One,remaining-import-${stamp},false,Style,One,25\n`;
      const form = new FormData();
      form.append(
        "file",
        new Blob([csv], { type: "text/csv" }),
        "remaining-" + stamp + ".csv",
      );
      const started = await api("/admin/products/import", {
        method: "POST",
        form,
      });
      assert.ok(started.transaction_id);
      fixtures.importTransaction = started.transaction_id;
      await api(`/admin/products/import/${started.transaction_id}/confirm`, {
        method: "POST",
        body: {},
      });
      let product;
      for (let i = 0; i < 25; i++) {
        const found = await api("/admin/products?handle=" + handle);
        product = found.products?.[0];
        if (product) break;
        await new Promise((r) => setTimeout(r, 200));
      }
      assert.ok(product?.id, "Confirmed imported Product missing");
      fixtures.importProduct = product.id;
      cleanup.push(() =>
        api(`/admin/products/${product.id}`, { method: "DELETE" }),
      );
      const newerHandle = "remaining-chunk-" + stamp;
      const content = `Product Handle,Product Title,Product Status,Variant Title,Variant SKU,Variant Manage Inventory,Variant Option 1 Name,Variant Option 1 Value,Variant Price EUR\n${newerHandle},Remaining Chunk ${stamp},draft,One,remaining-chunk-${stamp},false,Style,One,25\n`;
      const upload = new FormData();
      upload.append(
        "files",
        new Blob([content], { type: "text/csv" }),
        "remaining-chunk-" + stamp + ".csv",
      );
      const file = (
        await api("/admin/uploads", { method: "POST", form: upload })
      ).files[0];
      cleanup.push(() =>
        api("/admin/uploads/" + file.id, { method: "DELETE" }),
      );
      const chunk = await api("/admin/products/imports", {
        method: "POST",
        body: {
          file_key: file.id,
          originalname: "remaining-chunk-" + stamp + ".csv",
          extension: "csv",
          size: content.length,
          mime_type: "text/csv",
        },
      });
      assert.ok(chunk.transaction_id);
      fixtures.chunkTransaction = chunk.transaction_id;
      await api(`/admin/products/imports/${chunk.transaction_id}/confirm`, {
        method: "POST",
        body: {},
      });
      let chunkProduct;
      for (let i = 0; i < 25; i++) {
        chunkProduct = (await api("/admin/products?handle=" + newerHandle))
          .products?.[0];
        if (chunkProduct) break;
        await new Promise((r) => setTimeout(r, 200));
      }
      assert.ok(chunkProduct?.id, "Confirmed chunk import missing");
      cleanup.push(() =>
        api(`/admin/products/${chunkProduct.id}`, { method: "DELETE" }),
      );
    },
  );
  await scenario(
    "Native workflow run and asynchronous import success/failure callbacks",
    async () => {
      const workflow = "import-products",
        successId = "remaining-success-" + stamp,
        failureId = "remaining-failure-" + stamp;
      const csv = (handle) =>
        `Product Handle,Product Title,Product Status,Variant Title,Variant Manage Inventory,Variant Option 1 Name,Variant Option 1 Value\n${handle},Remaining Async ${stamp},draft,One,false,Style,One\n`;
      const handle = "remaining-async-" + stamp;
      await api(`/admin/workflows-executions/${workflow}/run`, {
        method: "POST",
        body: {
          transaction_id: successId,
          input: { filename: "remaining-async.csv", fileContent: csv(handle) },
        },
      });
      const subscriptions = [
        subscribe(
          `/admin/workflows-executions/${workflow}/subscribe`,
          workflow,
        ),
        subscribe(
          `/admin/workflows-executions/${workflow}/${successId}/subscribe`,
          workflow,
        ),
      ];
      await new Promise((r) => setTimeout(r, 150));
      await api(`/admin/workflows-executions/${workflow}/steps/success`, {
        method: "POST",
        body: {
          transaction_id: successId,
          step_id: "wait-confirmation-product-import",
          response: true,
        },
      });
      await Promise.all(subscriptions);
      let product;
      for (let i = 0; i < 25; i++) {
        product = (await api("/admin/products?handle=" + handle)).products?.[0];
        if (product) break;
        await new Promise((r) => setTimeout(r, 200));
      }
      assert.ok(product?.id, "Async success import missing");
      cleanup.push(() =>
        api(`/admin/products/${product.id}`, { method: "DELETE" }),
      );
      await api(`/admin/workflows-executions/${workflow}/run`, {
        method: "POST",
        body: {
          transaction_id: failureId,
          input: {
            filename: "remaining-failure.csv",
            fileContent: csv("remaining-failed-" + stamp),
          },
        },
      });
      const failed = await api(
        `/admin/workflows-executions/${workflow}/steps/failure`,
        {
          method: "POST",
          body: {
            transaction_id: failureId,
            step_id: "wait-confirmation-product-import",
            response: {
              message: "Synthetic cancellation before import confirmation",
            },
          },
        },
      );
      assert.equal(failed.success, true);
      const shouldNotExist = await api(
        "/admin/products?handle=remaining-failed-" + stamp,
      );
      assert.equal(shouldNotExist.products.length, 0);
    },
  );
  await scenario(
    "Import completion emits a retrievable native feed notification",
    async () => {
      const list = await api("/admin/notifications?channel=feed&limit=40");
      const own = list.notifications.find((n) =>
        n.data?.description?.includes(stamp),
      );
      assert.ok(own?.id, "Own native import completion notification absent");
      const detail = (await api(`/admin/notifications/${own.id}`)).notification;
      assert.equal(detail.id, own.id);
      assert.match(detail.data.description, /completed successfully/);
    },
  );
  await scenario(
    "Workflow execution detail queries reference actual persisted executions",
    async () => {
      const list = await api("/admin/workflows-executions?limit=10");
      const e = list.workflow_executions?.[0];
      assert.ok(e?.id, "No stored workflow execution fixture");
      fixtures.execution = {
        id: e.id,
        workflow_id: e.workflow_id,
        transaction_id: e.transaction_id,
      };
      const a = (await api(`/admin/workflows-executions/${e.id}`))
        .workflow_execution;
      assert.equal(a.id, e.id);
      const b = (
        await api(
          `/admin/workflows-executions/${e.workflow_id}/${e.transaction_id}`,
        )
      ).workflow_execution;
      assert.equal(b.id, e.id);
    },
  );
} catch (e) {
  scenarios.push({
    label: "initialization",
    result: "failed",
    error: e.message,
  });
  console.error(e.stack);
} finally {
  const cleanupErrors = [];
  for (const action of cleanup.reverse())
    try {
      await action();
    } catch (e) {
      cleanupErrors.push(e.message);
    }
  const ids = new Set(
    trace.filter((t) => t.positive && t.operationId).map((t) => t.operationId),
  );
  const operations = inventory.operations
    .filter((o) => ids.has(o.id))
    .map((o) => ({
      id: o.id,
      method: o.method,
      path: o.path,
      family: o.family,
      proofStatus: "HTTP_POSITIVE",
    }));
  await mkdir("artifacts/b2b-guide", { recursive: true });
  const result =
    scenarios.some((s) => s.result === "failed") || cleanupErrors.length
      ? "failed"
      : "passed";
  await writeFile(
    "artifacts/b2b-guide/remaining-receipt.json",
    JSON.stringify(
      {
        result,
        scope:
          "Own synthetic native fixtures only; no global settings or root merchant mutation",
        fixtures,
        scenarios,
        operations,
        trace,
        unproven,
        cleanupErrors,
      },
      null,
      2,
    ) + "\n",
  );
  console.log(
    JSON.stringify({
      result,
      calls: trace.length,
      positiveOperations: operations.length,
      failedScenarios: scenarios.filter((s) => s.result === "failed").length,
      cleanupErrors: cleanupErrors.length,
    }),
  );
  if (result === "failed") process.exitCode = 1;
}
