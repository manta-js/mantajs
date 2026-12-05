import assert from "node:assert/strict";
import { readFile, writeFile, mkdir } from "node:fs/promises";
const base = process.env.BACKEND_URL || "http://127.0.0.1:9102";
assert.match(base, /^http:\/\/(127\.0\.0\.1|localhost):9102$/);
const inventory = JSON.parse(
  await readFile("docs/b2b-guide/native-capabilities.json", "utf8"),
);
const stamp = Date.now().toString(36),
  name = `NativeGuide ${stamp}`;
const trace = [],
  scenarios = [],
  cleanup = [],
  fixtures = {};
let token, key, customerToken;
const output = "artifacts/b2b-guide/native-common-receipt.json";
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
  { method = "GET", body, auth = token, expect = true } = {},
) {
  const res = await fetch(base + path, {
    method,
    headers: {
      "content-type": "application/json",
      ...(key ? { "x-publishable-api-key": key } : {}),
      ...(auth ? { authorization: `Bearer ${auth}` } : {}),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const data = await res.json().catch(() => null),
    op = operation(method, path);
  trace.push({
    method,
    path,
    status: res.status,
    operationId: op?.id ?? null,
    positive: res.ok,
    ...(!res.ok ? { error: data } : {}),
    ...(res.ok ? { responseKeys: Object.keys(data || {}) } : {}),
  });
  if (expect)
    assert.ok(
      res.ok,
      `${method} ${path} ${res.status}: ${JSON.stringify(data)}`,
    );
  return data;
}
async function scenario(label, fn) {
  try {
    await fn();
    scenarios.push({ label, result: "passed" });
  } catch (e) {
    scenarios.push({ label, result: "failed", error: e.message });
    console.error(label, e.message.slice(0, 400));
  }
}
async function create(family, field, body, update) {
  let entity;
  await scenario(family, async () => {
    const result = await api(`/admin/${family}`, { method: "POST", body });
    entity = result[field];
    assert.ok(entity?.id, JSON.stringify(result));
    fixtures[family] = entity;
    cleanup.push(async () => {
      if (family === "api-keys")
        await api(`/admin/api-keys/${entity.id}/revoke`, {
          method: "POST",
          body: {},
        });
      await api(`/admin/${family}/${entity.id}`, { method: "DELETE" });
    });
    await api(`/admin/${family}/${entity.id}`);
    await api(`/admin/${family}`);
    if (update)
      await api(`/admin/${family}/${entity.id}`, {
        method: "POST",
        body: update,
      });
  });
  return entity;
}
try {
  const config = await api("/demo/config", { auth: null });
  assert.equal(
    config.core_demo,
    true,
    "Only synthetic Core-only demo is authorized",
  );
  key = config.publishable_key;
  token = (
    await api("/auth/user/emailpass", {
      method: "POST",
      auth: null,
      body: { email: "demo-admin@example.test", password: "DemoAdmin!2026" },
    })
  ).token;
  customerToken = (
    await api("/auth/customer/emailpass", {
      method: "POST",
      auth: null,
      body: config.alice,
    })
  ).token;
  // Read-only global routes: even failures remain recorded and never count as proof.
  for (const op of inventory.operations.filter(
    (o) =>
      o.source.installed &&
      o.method === "GET" &&
      !o.path.includes("{") &&
      o.path.startsWith("/admin/"),
  )) {
    await api(op.path, { expect: false });
  }
  for (const [f, k, b, u] of [
    [
      "product-options",
      "product_option",
      { title: name, values: ["NativeGuide One", "NativeGuide Two"] },
      { title: name + " revised" },
    ],
    [
      "promotions",
      "promotion",
      {
        code: "NATIVEGUIDE" + stamp,
        type: "standard",
        status: "draft",
        application_method: {
          type: "percentage",
          value: 10,
          target_type: "items",
          allocation: "across",
        },
      },
      { limit: 5 },
    ],
    [
      "collections",
      "collection",
      { title: name },
      { title: name + " revised" },
    ],
    [
      "product-categories",
      "product_category",
      { name, is_active: true },
      { description: name },
    ],
    [
      "product-types",
      "product_type",
      { value: name },
      { value: name + " revised" },
    ],
    [
      "product-tags",
      "product_tag",
      { value: name },
      { value: name + " revised" },
    ],
    [
      "shipping-profiles",
      "shipping_profile",
      { name, type: "default" },
      { name: name + " revised" },
    ],
    [
      "shipping-option-types",
      "shipping_option_type",
      { label: name, code: "nativeguide-" + stamp },
      { description: name },
    ],
    [
      "stock-locations",
      "stock_location",
      { name },
      { name: name + " revised" },
    ],
    ["sales-channels", "sales_channel", { name }, { description: name }],
    [
      "inventory-items",
      "inventory_item",
      { title: name, sku: "nativeguide-" + stamp },
      { description: name },
    ],
    [
      "customer-groups",
      "customer_group",
      { name },
      { name: name + " revised" },
    ],
    [
      "customers",
      "customer",
      {
        email: `nativeguide-${stamp}@example.test`,
        first_name: "NativeGuide",
        last_name: stamp,
      },
      { first_name: "NativeGuide revised" },
    ],
    [
      "api-keys",
      "api_key",
      { title: name, type: "publishable" },
      { title: name + " revised" },
    ],
    [
      "return-reasons",
      "return_reason",
      { label: name, value: "nativeguide-" + stamp },
      { description: name, label: name, value: "nativeguide-" + stamp },
    ],
    [
      "refund-reasons",
      "refund_reason",
      { label: name, code: "nativeguide-" + stamp },
      { description: name },
    ],
    [
      "regions",
      "region",
      { name, currency_code: "eur", countries: [], automatic_taxes: false },
      { name: name + " revised" },
    ],
    [
      "campaigns",
      "campaign",
      { name, campaign_identifier: "nativeguide-" + stamp },
      { name: name + " revised" },
    ],
    [
      "price-lists",
      "price_list",
      { title: name, description: name, status: "draft", type: "sale" },
      { description: name + " revised" },
    ],
  ])
    await create(f, k, b, u);
  const f = fixtures;
  const existingPreferences = (
    await api(
      "/admin/price-preferences?attribute=region_id&value=" + f.regions.id,
    )
  ).price_preferences;
  for (const pref of existingPreferences)
    await api("/admin/price-preferences/" + pref.id, { method: "DELETE" });
  await create(
    "price-preferences",
    "price_preference",
    { attribute: "region_id", value: f.regions.id, is_tax_inclusive: false },
    { is_tax_inclusive: true },
  );
  await scenario("buyget native promotion rules", async () => {
    const promotion = await create(
      "promotions",
      "promotion",
      {
        code: "NATIVEGUIDEBUY" + stamp,
        type: "buyget",
        status: "draft",
        application_method: {
          type: "percentage",
          value: 100,
          target_type: "items",
          allocation: "each",
          max_quantity: 1,
          apply_to_quantity: 1,
          buy_rules_min_quantity: 1,
          target_rules: [
            {
              attribute: "product_id",
              operator: "eq",
              values: ["NativeGuide-" + stamp],
            },
          ],
          buy_rules: [
            {
              attribute: "product_id",
              operator: "eq",
              values: ["NativeGuide-" + stamp],
            },
          ],
        },
      },
      { limit: 3 },
    );
    assert.ok(promotion);
    await api("/admin/promotions/" + promotion.id + "/buy-rules/batch", {
      method: "POST",
      body: {
        create: [
          {
            attribute: "product_id",
            operator: "eq",
            values: ["NativeGuideSecond-" + stamp],
          },
        ],
      },
    });
  });
  await scenario("native currencies and global read details", async () => {
    await api("/admin/currencies/eur");
    await api("/store/currencies/eur", { auth: null });
    await api("/store/payment-providers?region_id=" + config.region_id, {
      auth: null,
    });
    const store = (await api("/admin/stores")).stores[0];
    await api("/admin/stores/" + store.id);
    const me = (await api("/admin/users/me")).user;
    await api("/admin/users/" + me.id);
  });
  await scenario("shared product option values", async () => {
    const o = f["product-options"];
    const root = "/admin/product-options/" + o.id;
    const values = (await api(root + "/values")).product_option_values;
    for (const v of values) {
      await api(root + "/values/" + v.id);
      await api(root + "/values/" + v.id, {
        method: "POST",
        body: { metadata: { nativeguide: stamp } },
      });
    }
    await api("/store/product-options/" + o.id, { auth: null });
    await api(root + "/values/" + values.at(-1).id, { method: "DELETE" });
  });
  await scenario("native promotion rules and campaign links", async () => {
    const p = "/admin/promotions/" + f.promotions.id;
    for (const type of ["rules", "target-rules"]) {
      await api(p + "/" + type);
      await api(p + "/" + type + "/batch", {
        method: "POST",
        body: {
          create: [
            {
              attribute: type === "rules" ? "customer_id" : "product_id",
              operator: "eq",
              values: ["NativeGuide-" + stamp],
            },
          ],
        },
      });
    }
    await api(
      "/admin/promotions/rule-attribute-options/rules?promotion_type=standard",
    );
    await api("/admin/promotions/rule-value-options/rules/currency_code");
    await api("/admin/campaigns/" + f.campaigns.id + "/promotions", {
      method: "POST",
      body: { add: [f.promotions.id] },
    });
    await api("/admin/campaigns/" + f.campaigns.id + "/promotions", {
      method: "POST",
      body: { remove: [f.promotions.id] },
    });
  });
  await scenario("isolated tax region and rate CRUD", async () => {
    const regions = (await api("/admin/tax-regions")).tax_regions;
    const country = ["aq", "bv", "hm", "gs"].find(
      (c) => !regions.some((r) => r.country_code === c),
    );
    assert.ok(country, "No isolated tax country available");
    const region = await create(
      "tax-regions",
      "tax_region",
      {
        country_code: country,
        provider_id: "tp_system",
        metadata: { nativeguide: stamp },
      },
      { metadata: { nativeguide: stamp, revised: true } },
    );
    assert.ok(region);
    const rate = await create(
      "tax-rates",
      "tax_rate",
      {
        name,
        code: "nativeguide-" + stamp,
        tax_region_id: region.id,
        rate: 0,
        is_default: false,
      },
      { name: name + " revised" },
    );
    assert.ok(rate);
    const rr = await api("/admin/tax-rates/" + rate.id + "/rules", {
      method: "POST",
      body: { reference: "product", reference_id: "NativeGuide-" + stamp },
    });
    const rule = rr.tax_rate.rules[0];
    await api("/admin/tax-rates/" + rate.id + "/rules/" + rule.id, {
      method: "DELETE",
    });
  });
  await scenario(
    "own location fulfillment set and service zone CRUD",
    async () => {
      const location = f["stock-locations"].id;
      await api(
        "/admin/stock-locations/" + location + "/fulfillment-providers",
        { method: "POST", body: { add: ["manual_manual"] } },
      );
      const response = await api(
        "/admin/stock-locations/" +
          location +
          "/fulfillment-sets?fields=*fulfillment_sets",
        { method: "POST", body: { name, type: "shipping" } },
      );
      const fs = response.stock_location.fulfillment_sets[0];
      cleanup.push(() =>
        api("/admin/fulfillment-sets/" + fs.id, { method: "DELETE" }),
      );
      const root = "/admin/fulfillment-sets/" + fs.id + "/service-zones";
      const set = (
        await api(root, {
          method: "POST",
          body: { name, geo_zones: [{ type: "country", country_code: "fr" }] },
        })
      ).fulfillment_set;
      const zone = set.service_zones[0];
      cleanup.push(() => api(root + "/" + zone.id, { method: "DELETE" }));
      await api(root + "/" + zone.id);
      await api(root + "/" + zone.id, {
        method: "POST",
        body: { name: name + " revised" },
      });
      const option = await create(
        "shipping-options",
        "shipping_option",
        {
          name,
          service_zone_id: zone.id,
          shipping_profile_id: f["shipping-profiles"].id,
          provider_id: "manual_manual",
          price_type: "flat",
          type_id: f["shipping-option-types"].id,
          prices: [{ currency_code: "eur", amount: 5 }],
        },
        { name: name + " revised" },
      );
      assert.ok(option);
      await api("/admin/shipping-options/" + option.id + "/rules/batch", {
        method: "POST",
        body: {
          create: [{ attribute: "is_return", operator: "eq", value: "false" }],
        },
      });
      await api("/admin/fulfillment-providers/manual_manual/options");
    },
  );

  await scenario("customer group membership", async () => {
    await api(`/admin/customer-groups/${f["customer-groups"].id}/customers`, {
      method: "POST",
      body: { add: [f.customers.id] },
    });
    await api(
      `/admin/customer-groups/${f["customer-groups"].id}?fields=*customers`,
    );
    await api(`/admin/customer-groups/${f["customer-groups"].id}/customers`, {
      method: "POST",
      body: { remove: [f.customers.id] },
    });
  });
  await scenario("customer address CRUD", async () => {
    const root = `/admin/customers/${f.customers.id}/addresses`;
    await api(root, {
      method: "POST",
      body: {
        address_1: "1 Synthetic Street",
        country_code: "fr",
        city: "Paris",
        first_name: "NativeGuide",
      },
    });
    const a = (await api(root)).addresses[0];
    await api(`${root}/${a.id}`);
    await api(`${root}/${a.id}`, { method: "POST", body: { city: "Lyon" } });
    await api(`${root}/${a.id}`, { method: "DELETE" });
  });
  await scenario("inventory levels and reservation CRUD", async () => {
    const root = `/admin/inventory-items/${f["inventory-items"].id}/location-levels`;
    const location_id = f["stock-locations"].id;
    await api(root, {
      method: "POST",
      body: { location_id, stocked_quantity: 20 },
    });
    await api(root);
    await api(`${root}/${location_id}`, {
      method: "POST",
      body: { stocked_quantity: 21 },
    });
    cleanup.push(async () => {
      await api(root + "/" + location_id, {
        method: "POST",
        body: { stocked_quantity: 0, incoming_quantity: 0 },
      });
      await api(root + "/" + location_id, { method: "DELETE" });
    });
    const r = await create(
      "reservations",
      "reservation",
      {
        inventory_item_id: f["inventory-items"].id,
        location_id,
        quantity: 1,
        description: name,
      },
      { quantity: 2 },
    );
    assert.ok(r);
    await api(root + "/batch", {
      method: "POST",
      body: { update: [{ location_id, stocked_quantity: 25 }] },
    });
    await api("/admin/inventory-items/location-levels/batch", {
      method: "POST",
      body: {
        update: [
          {
            inventory_item_id: f["inventory-items"].id,
            location_id,
            stocked_quantity: 26,
          },
        ],
      },
    });
  });
  await scenario("sales channel location and key links", async () => {
    for (const p of [
      `/admin/stock-locations/${f["stock-locations"].id}/sales-channels`,
      `/admin/api-keys/${f["api-keys"].id}/sales-channels`,
    ]) {
      await api(p, { method: "POST", body: { add: [f["sales-channels"].id] } });
      await api(p, {
        method: "POST",
        body: { remove: [f["sales-channels"].id] },
      });
    }
  });
  await scenario("product native CRUD and Store counterparts", async () => {
    const product = await create(
      "products",
      "product",
      {
        title: name,
        handle: "nativeguide-" + stamp,
        status: "published",
        collection_id: f.collections.id,
        type_id: f["product-types"].id,
        tags: [{ id: f["product-tags"].id }],
        categories: [{ id: f["product-categories"].id }],
        shipping_profile_id: f["shipping-profiles"].id,
        sales_channels: [{ id: config.sales_channel_id }],
        options: [{ title: "Size", values: ["One", "Two"] }],
        variants: [
          {
            title: "One",
            options: { Size: "One" },
            manage_inventory: false,
            prices: [{ currency_code: "eur", amount: 17 }],
          },
        ],
      },
      { subtitle: name },
    );
    assert.ok(product);
    const p = `/admin/products/${product.id}`;
    await api(`${p}/options`);
    await api(`${p}/options/batch`, {
      method: "POST",
      body: {
        update: [{ product_option_id: product.options[0].id, title: "Size" }],
      },
    });
    await api(`${p}/variants`);
    const variant = product.variants[0];
    await api(`${p}/variants/${variant.id}`);
    await api("/store/product-variants/" + variant.id, { auth: null });
    await api(`${p}/variants/batch`, {
      method: "POST",
      body: { update: [{ id: variant.id, title: "NativeGuide batch" }] },
    });
    await api("/admin/products/batch", {
      method: "POST",
      body: { update: [{ id: product.id, subtitle: "NativeGuide batch" }] },
    });
    await api(`${p}/variants/${variant.id}`, {
      method: "POST",
      body: { title: "NativeGuide One" },
    });
    await api(`${p}/variants/${variant.id}/inventory-items`, {
      method: "POST",
      body: {
        inventory_item_id: f["inventory-items"].id,
        required_quantity: 1,
      },
    });
    await api(
      `${p}/variants/${variant.id}/inventory-items/${f["inventory-items"].id}`,
      { method: "POST", body: { required_quantity: 2 } },
    );
    await api(
      `${p}/variants/${variant.id}/inventory-items/${f["inventory-items"].id}`,
      { method: "DELETE" },
    );
    const v = (
      await api(`${p}/variants`, {
        method: "POST",
        body: {
          title: "Two",
          options: { Size: "Two" },
          manage_inventory: false,
          prices: [{ currency_code: "eur", amount: 19 }],
        },
      })
    ).product.variants.find((v) => v.title === "Two");
    await api(`${p}/variants/${v.id}`, { method: "DELETE" });
    await api(`/store/products/${product.id}?region_id=${config.region_id}`, {
      auth: null,
    });
    await api(
      `/store/products?id[]=${product.id}&region_id=${config.region_id}`,
      { auth: null },
    );
    await api(`/admin/collections/${f.collections.id}/products`, {
      method: "POST",
      body: { add: [product.id] },
    });
    await api(`/admin/collections/${f.collections.id}/products`, {
      method: "POST",
      body: { remove: [product.id] },
    });
    await api(
      `/admin/product-categories/${f["product-categories"].id}/products`,
      { method: "POST", body: { add: [product.id] } },
    );
    await api(
      `/admin/product-categories/${f["product-categories"].id}/products`,
      { method: "POST", body: { remove: [product.id] } },
    );
    await api(`/admin/sales-channels/${f["sales-channels"].id}/products`, {
      method: "POST",
      body: { add: [product.id] },
    });
    await api(`/admin/sales-channels/${f["sales-channels"].id}/products`, {
      method: "POST",
      body: { remove: [product.id] },
    });
    await api(`/admin/price-lists/${f["price-lists"].id}/prices/batch`, {
      method: "POST",
      body: {
        create: [{ variant_id: variant.id, currency_code: "eur", amount: 13 }],
      },
    });
    await api(`/admin/price-lists/${f["price-lists"].id}/prices`);
    await api(`/admin/price-lists/${f["price-lists"].id}/products`, {
      method: "POST",
      body: { remove: [product.id] },
    });
  });
  for (const [family, entity] of Object.entries(f)) {
    const path = `/store/${family}/${entity.id}`;
    if (operation("GET", path)) await api(path, { auth: null, expect: false });
  }
  for (const op of inventory.operations.filter(
    (o) =>
      o.source.installed &&
      o.method === "GET" &&
      !o.path.includes("{") &&
      o.path.startsWith("/store/"),
  )) {
    await api(op.path, { auth: customerToken, expect: false });
  }
  await api("/admin/users/me");
  await api("/store/customers/me", { auth: customerToken });
} catch (e) {
  scenarios.push({ label: "setup", result: "failed", error: e.message });
} finally {
  for (const fn of cleanup.reverse()) await scenario("cleanup", fn);
  const positiveIds = [
    ...new Set(
      trace
        .filter((t) => t.positive && t.operationId)
        .map((t) => t.operationId),
    ),
  ];
  const operations = inventory.operations
    .filter((o) => positiveIds.includes(o.id))
    .map((o) => ({
      id: o.id,
      method: o.method,
      path: o.path,
      family: o.family,
      proofStatus: "HTTP_POSITIVE",
      calls: trace.filter((t) => t.positive && t.operationId === o.id),
    }));
  await mkdir("artifacts/b2b-guide", { recursive: true });
  await writeFile(
    output,
    JSON.stringify(
      {
        schemaVersion: 1,
        generatedAt: new Date().toISOString(),
        base,
        scope:
          "Shared native capabilities reused unchanged in Core-only synthetic demo. Positive HTTP proves only each recorded operation, not a complete family. No Cloud loyalty or disabled RBAC claimed.",
        fixturePrefix: name,
        counts: {
          requests: trace.length,
          positiveRequests: trace.filter((t) => t.positive).length,
          positiveOperations: operations.length,
          families: new Set(operations.map((o) => o.family)).size,
          failedScenarios: scenarios.filter((s) => s.result === "failed")
            .length,
        },
        operations,
        scenarios,
        trace,
        unproven: inventory.operations
          .filter((o) => o.source.installed && !positiveIds.includes(o.id))
          .map((o) => o.id),
      },
      null,
      2,
    ) + "\n",
  );
  process.exitCode = scenarios.some((s) => s.result === "failed") ? 1 : 0;
  console.log(
    JSON.stringify({
      output,
      positiveOperations: operations.length,
      requests: trace.length,
      failedScenarios: scenarios.filter((s) => s.result === "failed"),
    }),
  );
}
