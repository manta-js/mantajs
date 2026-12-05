import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
const base = process.env.BACKEND_URL || "http://127.0.0.1:9102";
assert.match(base, /^http:\/\/(127\.0\.0\.1|localhost):\d+$/);
let key, admin, alice;
const trace = [];
async function api(
  path,
  { method = "GET", body, auth = alice, status = 200 } = {},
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
  trace.push({ method, path, status: response.status });
  assert.ok(
    [status].flat().includes(response.status),
    `${method} ${path}: ${response.status} ${JSON.stringify(data)?.slice(0, 650)}`,
  );
  if (path.startsWith("/store/b2b/"))
    assert.match(
      response.headers.get("cache-control") || "",
      /private.*no-store/,
    );
  return data;
}
const fixture = await api("/demo/config", { auth: null });
assert.equal(fixture.core_demo, true, "Requires the isolated Core demo");
key = fixture.publishable_key;
alice = (
  await api("/auth/customer/emailpass", {
    method: "POST",
    auth: null,
    body: fixture.alice,
  })
).token;
admin = (
  await api("/auth/user/emailpass", {
    method: "POST",
    auth: null,
    body: { email: "demo-admin@example.test", password: "DemoAdmin!2026" },
  })
).token;
const cp = `/store/b2b/companies/${fixture.company_ids.A}`;
const context = `region_id=${fixture.region_id}&sales_channel_id=${fixture.sales_channel_id}&country_code=fr`;
const stamp = `catalog-parity-${Date.now()}`;
let product, collection;
const noPrices = (value) =>
  Array.isArray(value)
    ? value.map(noPrices)
    : value && typeof value === "object"
      ? Object.fromEntries(
          Object.entries(value)
            .filter(([key]) => key !== "calculated_price")
            .map(([key, item]) => [key, noPrices(item)]),
        )
      : value;
const sameFixturePrices = (companyVariants, nativeVariants) => {
  for (const variant of companyVariants) {
    const native = nativeVariants.find((item) => item.id === variant.id);
    assert.ok(native, `Missing native variant ${variant.id}`);
    assert.deepEqual(
      variant.calculated_price,
      native.calculated_price,
      `Unruled fixture price ${variant.id}`,
    );
  }
};
try {
  const source = (
    await api(
      `/admin/products/${fixture.product_id}?fields=id,shipping_profile_id`,
      { auth: admin },
    )
  ).product;
  collection = (
    await api("/admin/collections", {
      method: "POST",
      auth: admin,
      body: { title: stamp, handle: stamp },
    })
  ).collection;
  product = (
    await api("/admin/products", {
      method: "POST",
      auth: admin,
      body: {
        title: stamp,
        handle: stamp,
        status: "published",
        description: "Native Company catalog parity fixture",
        subtitle: "Full native fields",
        material: "cotton",
        weight: 250,
        shipping_profile_id: source.shipping_profile_id,
        collection_id: collection.id,
        sales_channels: [{ id: fixture.sales_channel_id }],
        options: [{ title: "Size", values: ["S", "L"] }],
        variants: ["S", "L"].map((size, index) => ({
          title: size,
          sku: `${stamp}-${size}`,
          manage_inventory: false,
          options: { Size: size },
          prices: [{ currency_code: "eur", amount: 120 + index }],
        })),
      },
    })
  ).product;
  const pid = product.id,
    vid = product.variants[0].id;
  const filters = [
    `id=${pid}`,
    `handle=${stamp}`,
    `q=${stamp}`,
    `collection_id[]=${collection.id}`,
    `variants[sku]=${stamp}-S`,
    `variants[options][value]=S`,
  ];
  for (const filter of filters) {
    const query = `${context}&${filter}&order=title&limit=1&fields=id,title,handle,subtitle,description,material,weight,*collection,*options,*variants.options,variants.id,variants.sku,*variants.calculated_price`;
    const native = await api(`/store/products?${query}`);
    const company = await api(`${cp}/products?${query}`);
    assert.ok(
      native.products.some((p) => p.id === pid),
      `Fixture missing: ${filter}`,
    );
    assert.deepEqual(
      noPrices(company),
      noPrices(native),
      `Native product filters and projection: ${filter}`,
    );
    sameFixturePrices(
      company.products[0].variants,
      native.products[0].variants,
    );
  }
  for (const filter of [
    `id=${vid}`,
    `sku=${stamp}-S`,
    `product_id=${pid}`,
    "options[value]=S",
  ]) {
    const query = `${context}&${filter}&limit=100&order=sku&fields=id,sku,*options,*calculated_price`;
    const native = await api(`/store/product-variants?${query}`);
    const company = await api(`${cp}/product-variants?${query}`);
    assert.deepEqual(
      noPrices(company),
      noPrices(native),
      `Native variant filter: ${filter}`,
    );
    sameFixturePrices(
      company.variants.filter((variant) =>
        product.variants.some((item) => item.id === variant.id),
      ),
      native.variants,
    );
  }
  for (const [kind, resource, root] of [
    ["products", pid, "product"],
    ["product-variants", vid, "variant"],
  ]) {
    const fields =
      root === "product"
        ? "id,title,subtitle,material,weight,*options,*variants.options,*variants.calculated_price,variants.inventory_quantity"
        : "id,sku,*options,*calculated_price,inventory_quantity";
    const query = `${context}&fields=${fields}`;
    const native = await api(`/store/${kind}/${resource}?${query}`);
    const company = await api(`${cp}/${kind}/${resource}?${query}`);
    assert.deepEqual(noPrices(company), noPrices(native));
    assert.equal(
      company[root].id,
      resource,
      "Detail must return the URL resource, not the first catalog item",
    );
    sameFixturePrices(
      root === "product" ? company.product.variants : [company.variant],
      root === "product" ? native.product.variants : [native.variant],
    );
    assert.ok(company[root]);
    await api(`${cp}/${kind}/missing_${stamp}?${context}`, { status: 404 });
  }
  const fixtureVariant = fixture.variant_id || fixture.variant_ids[0];
  const personal = (
    await api(
      `/store/product-variants/${fixtureVariant}?${context}&fields=id,product_id,product.type_id,*calculated_price`,
    )
  ).variant.calculated_price;
  assert.equal(personal.calculated_amount, 100);
  for (const [companyId, amount] of [
    [fixture.company_ids.A, 80],
    [fixture.company_ids.B, 65],
  ]) {
    const companyPath = `/store/b2b/companies/${companyId}`;
    const variants = await api(
      `${companyPath}/product-variants/${fixtureVariant}?${context}&fields=id,product_id,product.type_id,*calculated_price`,
    );
    assert.equal(variants.variant.calculated_price.calculated_amount, amount);
    assert.deepEqual(
      Object.keys(variants.variant.calculated_price).sort(),
      Object.keys(personal).sort(),
      "Company pricing preserves native calculated-price fields",
    );
    assert.equal(
      variants.variant.calculated_price.currency_code,
      personal.currency_code,
    );
    assert.ok(
      "calculated_amount_with_tax" in variants.variant.calculated_price,
      "Native tax wrapper missing",
    );
  }
  // Medusa's allowed-field filter strips unknown selections rather than rejecting
  // them. Compare the real native response policy, including its status.
  const unknownFieldsQuery = `${context}&fields=private_secret`;
  const nativeUnknown = await api(`/store/products?${unknownFieldsQuery}`, {
    status: [200, 400],
  });
  const nativeUnknownStatus = trace.at(-1).status;
  const companyUnknown = await api(`${cp}/products?${unknownFieldsQuery}`, {
    status: nativeUnknownStatus,
  });
  const assertNoPrivateField = (value) => {
    if (!value || typeof value !== "object") return;
    assert.ok(
      !Object.hasOwn(value, "private_secret"),
      "Unknown private field must never be returned",
    );
    for (const child of Object.values(value)) assertNoPrivateField(child);
  };
  assertNoPrivateField(nativeUnknown);
  assertNoPrivateField(companyUnknown);
  assert.deepEqual(
    noPrices(companyUnknown),
    noPrices(nativeUnknown),
    "Native and Company unknown-field projection policies differ",
  );
  await api(`${cp}/products?${context}&unknown_filter=bad`, { status: 400 });
  await api(
    `${cp}/products?region_id=${fixture.region_id}&sales_channel_id=unknown`,
    { status: [400, 403] },
  );
  await api(`${cp}/products?${context}`, { auth: null, status: 401 });
  // Buyer authorization applies to every adapter, including requests made with a previously issued token.
  const customerId = (await api("/store/customers/me")).customer.id;
  await api(
    `/admin/b2b/companies/${fixture.company_ids.A}/buyers/${customerId}`,
    { method: "DELETE", auth: admin, status: 204 },
  );
  try {
    for (const suffix of [
      "products",
      `products/${pid}`,
      "product-variants",
      `product-variants/${vid}`,
    ])
      await api(`${cp}/${suffix}?${context}`, { status: 403 });
  } finally {
    await api(`/admin/b2b/companies/${fixture.company_ids.A}/buyers`, {
      method: "POST",
      auth: admin,
      body: { customer_id: customerId },
      status: [200, 201],
    });
  }
} finally {
  if (product)
    await api(`/admin/products/${product.id}`, {
      method: "DELETE",
      auth: admin,
    });
  if (collection)
    await api(`/admin/collections/${collection.id}`, {
      method: "DELETE",
      auth: admin,
    });
  const dir = "artifacts/company-catalog-parity";
  await mkdir(dir, { recursive: true });
  await writeFile(
    `${dir}/http.json`,
    JSON.stringify(
      { base, fixture_marker: stamp, checks: trace.length, trace },
      null,
      2,
    ),
  );
}
console.log(`${trace.length} Company catalog HTTP checks passed`);
