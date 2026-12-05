import assert from "node:assert/strict";
const host = "http://127.0.0.1:9101";
const f = await (await fetch(host + "/demo/config")).json();
let checks = 0;
async function call(path, { method = "GET", body, token, status = 200 } = {}) {
  const r = await fetch(host + path, {
    method,
    headers: {
      "content-type": "application/json",
      "x-publishable-api-key": f.publishable_key,
      ...(token ? { authorization: "Bearer " + token } : {}),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const data = await r.json().catch(() => null);
  checks++;
  assert.ok(
    [status].flat().includes(r.status),
    `${path} ${r.status} ${JSON.stringify(data).slice(0, 400)}`,
  );
  return data;
}
const login = async (type, body) =>
  (await call("/auth/" + type + "/emailpass", { method: "POST", body })).token;
const admin = await login("user", {
    email: "demo-admin@example.test",
    password: "DemoAdmin!2026",
  }),
  alice = await login("customer", f.alice),
  d = f.proposition_demo,
  A = f.company_ids.A;
const me = (await call("/store/customers/me", { token: alice })).customer;
const root = "/store/b2b/companies/" + A,
  aroot = "/admin/b2b/companies/" + A;
await call(aroot + "/buyers", {
  method: "POST",
  token: admin,
  status: 201,
  body: { customer_id: me.id },
});
await call("/admin/weight-shipping/rate-cards", { status: 401 });
// Clean configuration path: publish a new grid, select its provider option just
// as native Admin does, and use native drafts without the B2B quote wrapper.
const freshName = `Native setup ${Date.now()}`;
const freshTariff = {
  currency_code: "eur",
  is_tax_inclusive: true,
  zones: [
    {
      name: "France",
      countries: ["fr"],
      bands: [
        { min_weight: 0, max_weight: 3000, amount: 12 },
        { min_weight: 3000, max_weight: 5000, amount: 18 },
        { min_weight: 5000, max_weight: 10000, amount: 25 },
      ],
    },
    {
      name: "United States",
      countries: ["us"],
      bands: [
        { min_weight: 0, max_weight: 3000, amount: 30 },
        { min_weight: 3000, max_weight: 5000, amount: 45 },
        { min_weight: 5000, max_weight: 10000, amount: 60 },
      ],
    },
  ],
};
const fresh = await call("/admin/weight-shipping/rate-cards", {
  token: admin,
  method: "POST",
  status: 201,
  body: { name: freshName, ...freshTariff },
});
const providerOptionsPath =
  "/admin/fulfillment-providers/weight-shipping_weight/options";
let offered = (await call(providerOptionsPath, { token: admin }))
  .fulfillment_options;
assert.ok(
  !offered.some((o) => o.rate_card_id === fresh.rate_card.id),
  "Unpublished grid is not selectable",
);
let freshOption;
try {
  await call(
    `/admin/weight-shipping/rate-cards/${fresh.rate_card.id}/publish`,
    {
      token: admin,
      method: "POST",
      body: { version_id: fresh.version.id },
    },
  );
  offered = (await call(providerOptionsPath, { token: admin }))
    .fulfillment_options;
  const selected = offered.find((o) => o.rate_card_id === fresh.rate_card.id);
  assert.equal(
    selected?.name,
    freshName,
    "Native provider option exposes the published grid by name",
  );
  assert.equal(
    selected.version_id,
    undefined,
    "Ordinary options follow active tariff revisions",
  );
  const { shipping_option: existing } = await call(
    `/admin/shipping-options/${d.weight_shipping_option_id}?fields=${encodeURIComponent("+service_zone_id,+shipping_profile_id")}`,
    { token: admin },
  );
  freshOption = (
    await call("/admin/shipping-options", {
      token: admin,
      method: "POST",
      body: {
        name: freshName,
        service_zone_id: existing.service_zone_id,
        shipping_profile_id: existing.shipping_profile_id,
        provider_id: "weight-shipping_weight",
        price_type: "calculated",
        data: selected,
        prices: [],
        type: {
          label: "Standard",
          description: "Native calculated setup proof",
          code: "native-setup",
        },
        rules: [
          { attribute: "enabled_in_store", operator: "eq", value: "true" },
          { attribute: "is_return", operator: "eq", value: "false" },
        ],
      },
    })
  ).shipping_option;
  assert.equal(freshOption.data.rate_card_id, fresh.rate_card.id);
  const { proposition: ttcQuote } = await call(aroot + "/propositions", {
    token: admin,
    method: "POST",
    status: 201,
    body: {
      customer_id: me.id,
      region_id: f.region_id,
      sales_channel_id: f.sales_channel_id,
      shipping_address_id: d.addresses.A.fr,
      items: [{ variant_id: f.variant_id, quantity: 3 }],
      shipping_option_id: freshOption.id,
    },
  });
  assert.equal(
    ttcQuote.draft_order.shipping_total,
    12,
    "Native 20% VAT is included in the provider's TTC amount, not added twice",
  );
  assert.equal(
    ttcQuote.draft_order.shipping_tax_total,
    2,
    "TTC12 splits into native HT10 plus VAT2",
  );
  assert.equal(
    ttcQuote.draft_order.total,
    300,
    "Native company pricing: HT240 items plus VAT48 plus TTC12 shipping",
  );
  const address = {
    first_name: "Alice",
    last_name: "Demo",
    address_1: "12 rue des Ateliers",
    city: "Paris",
    postal_code: "75002",
    country_code: "fr",
  };
  let native = (
    await call("/admin/draft-orders", {
      token: admin,
      method: "POST",
      status: [200, 201],
      body: {
        email: me.email,
        customer_id: me.id,
        region_id: f.region_id,
        sales_channel_id: f.sales_channel_id,
        shipping_address: address,
        items: [{ variant_id: f.variant_id, quantity: 3 }],
      },
    })
  ).draft_order;
  const np = `/admin/draft-orders/${native.id}`;
  const nativePost = (suffix, body = {}) =>
    call(np + suffix, { token: admin, method: "POST", body });
  const readNative = async () =>
    (
      await call(np + "?fields=" + encodeURIComponent("+shipping_total"), {
        token: admin,
      })
    ).draft_order;
  const confirmNative = async () => {
    await nativePost("/edit/confirm");
    return readNative();
  };
  await nativePost("/edit");
  await nativePost("/edit/shipping-methods", {
    shipping_option_id: freshOption.id,
  });
  native = await confirmNative();
  assert.equal(native.shipping_methods[0].amount, 12);
  assert.equal(
    native.shipping_methods[0].is_tax_inclusive,
    true,
    "Native draft persists provider TTC basis",
  );
  assert.equal(native.shipping_total, 12, "TTC shipping is not taxed twice");
  const mainId = native.items.find((i) => i.variant_id === f.variant_id).id;
  await nativePost("/edit");
  await nativePost(`/edit/items/item/${mainId}`, { quantity: 4 });
  native = await confirmNative();
  assert.equal(
    native.shipping_methods[0].amount,
    18,
    "Native confirmed quantity crosses threshold",
  );
  assert.equal(native.shipping_total, 18, "Native refresh retains TTC basis");
  await nativePost("/edit");
  await nativePost(`/edit/items/item/${mainId}`, { quantity: 6 });
  await call(np + "/edit", { token: admin, method: "DELETE" });
  native = await readNative();
  assert.equal(
    native.shipping_methods[0].amount,
    18,
    "Canceled native edit leaves confirmed shipping unchanged",
  );
  native = (
    await nativePost("", {
      shipping_address: {
        ...address,
        country_code: "us",
        city: "New York",
        postal_code: "10001",
      },
    })
  ).draft_order;
  assert.equal(
    native.shipping_methods[0].amount,
    45,
    "Native address change refreshes destination rate",
  );
  await nativePost("/edit");
  await nativePost(`/edit/items/item/${mainId}`, { quantity: 3 });
  native = await confirmNative();
  assert.equal(native.shipping_methods[0].amount, 30);
  await nativePost("/edit");
  await nativePost("/edit/items", {
    items: [{ variant_id: d.extra_variant_id, quantity: 1 }],
  });
  native = await confirmNative();
  assert.equal(
    native.items.find((i) => i.variant_id === d.extra_variant_id)
      ?.requires_shipping,
    true,
    "Native add-item retains the physical shipping-profile classification even without managed inventory",
  );
  assert.equal(
    native.shipping_methods[0].amount,
    45,
    "Adding a distinct product crosses threshold",
  );
  const extraId = native.items.find(
    (i) => i.variant_id === d.extra_variant_id,
  ).id;
  await nativePost("/edit");
  await nativePost(`/edit/items/item/${extraId}`, { quantity: 0 });
  native = await confirmNative();
  assert.equal(
    native.shipping_methods[0].amount,
    30,
    "Removing a product returns to lower threshold",
  );
  const incompatible = (
    await call(
      `/admin/weight-shipping/rate-cards/${fresh.rate_card.id}/versions`,
      {
        token: admin,
        method: "POST",
        status: 201,
        body: { ...freshTariff, is_tax_inclusive: false },
      },
    )
  ).version;
  await call(
    `/admin/weight-shipping/rate-cards/${fresh.rate_card.id}/publish`,
    {
      token: admin,
      method: "POST",
      status: 400,
      body: { version_id: incompatible.id },
    },
  );
  const { rate_card: afterRejected } = await call(
    `/admin/weight-shipping/rate-cards/${fresh.rate_card.id}`,
    { token: admin },
  );
  assert.equal(
    afterRejected.active_version_id,
    fresh.version.id,
    "Incompatible HT/TTC revision cannot corrupt attached draft amounts",
  );
} finally {
  if (freshOption?.id)
    await call(`/admin/shipping-options/${freshOption.id}`, {
      token: admin,
      method: "DELETE",
    });
  if (freshOption?.type?.id)
    await call(`/admin/shipping-option-types/${freshOption.type.id}`, {
      token: admin,
      method: "DELETE",
    });
  await call(`/admin/weight-shipping/rate-cards/${fresh.rate_card.id}`, {
    token: admin,
    method: "DELETE",
    status: 204,
  });
}
for (const [quantity, country, amount] of [
  [3, "fr", 12],
  [4, "fr", 18],
  [3, "us", 30],
  [4, "us", 45],
]) {
  const { quote } = await call("/admin/weight-shipping/calculate", {
    method: "POST",
    token: admin,
    body: {
      rate_card_id: d.rate_card_id,
      country_code: country,
      currency_code: "eur",
      items: [{ variant_id: f.variant_id, quantity }],
    },
  });
  assert.equal(quote.amount, amount);
}
let { cart } = await call(root + "/carts", {
  method: "POST",
  token: alice,
  status: 201,
  body: {
    region_id: f.region_id,
    sales_channel_id: f.sales_channel_id,
    address_id: d.addresses.A.fr,
  },
});
const cp = root + "/carts/" + cart.id;
cart = (
  await call(cp + "/line-items", {
    method: "POST",
    token: alice,
    body: { variant_id: f.variant_id, quantity: 3 },
  })
).cart;
cart = (
  await call(cp + "/shipping-methods", {
    method: "POST",
    token: alice,
    body: { option_id: d.weight_shipping_option_id },
  })
).cart;
assert.equal(cart.shipping_methods[0].amount, 12);
cart = (
  await call(cp + "/line-items/" + cart.items[0].id, {
    method: "POST",
    token: alice,
    body: { quantity: 4 },
  })
).cart;
assert.equal(cart.shipping_methods[0].amount, 18);
cart = (
  await call(cp, {
    method: "POST",
    token: alice,
    body: { address_id: d.addresses.A.us },
  })
).cart;
assert.equal(cart.shipping_methods[0].amount, 45);
cart = (
  await call(cp + "/line-items/" + cart.items[0].id, {
    method: "POST",
    token: alice,
    body: { quantity: 3 },
  })
).cart;
assert.equal(cart.shipping_methods[0].amount, 30);
let { proposition: p } = await call(aroot + "/propositions", {
  method: "POST",
  token: admin,
  status: 201,
  body: {
    customer_id: me.id,
    region_id: f.region_id,
    sales_channel_id: f.sales_channel_id,
    shipping_address_id: d.addresses.A.fr,
    items: [{ variant_id: f.variant_id, quantity: 3 }],
    shipping_option_id: d.weight_shipping_option_id,
  },
});
assert.equal(p.draft_order.shipping_methods[0].amount, 12);
const pp = aroot + "/propositions/" + p.id;
p = (
  await call(pp, {
    method: "POST",
    token: admin,
    body: {
      revision: p.revision,
      items: [{ variant_id: f.variant_id, quantity: 4 }],
    },
  })
).proposition;
assert.equal(p.draft_order.shipping_methods[0].amount, 18);
p = (
  await call(pp, {
    method: "POST",
    token: admin,
    body: { revision: p.revision, shipping_address_id: d.addresses.A.us },
  })
).proposition;
assert.equal(p.draft_order.shipping_methods[0].amount, 45);
p = (
  await call(pp, {
    method: "POST",
    token: admin,
    body: {
      revision: p.revision,
      items: [{ variant_id: f.variant_id, quantity: 3 }],
      shipping_address_id: d.addresses.A.fr,
      shipping_option_id: d.weight_shipping_option_id,
      custom_shipping_amount: 7,
    },
  })
).proposition;
assert.equal(p.draft_order.shipping_methods[0].amount, 7);
p = (
  await call(pp, {
    method: "POST",
    token: admin,
    body: {
      revision: p.revision,
      items: [{ variant_id: f.variant_id, quantity: 4 }],
    },
  })
).proposition;
assert.equal(
  p.draft_order.shipping_methods[0].amount,
  7,
  "Negotiated shipping survives quantity change",
);
p = (
  await call(pp, {
    method: "POST",
    token: admin,
    body: {
      revision: p.revision,
      shipping_option_id: d.weight_shipping_option_id,
    },
  })
).proposition;
assert.equal(
  p.draft_order.shipping_methods[0].amount,
  18,
  "Explicit reset to automatic",
);
const shippingPromoCode = `WEIGHTFREE_${Date.now()}`;
const { promotion: shippingPromo } = await call("/admin/promotions", {
  method: "POST",
  token: admin,
  status: 200,
  body: {
    code: shippingPromoCode,
    type: "standard",
    status: "active",
    is_automatic: false,
    rules: [{ attribute: "company_id", operator: "eq", values: [A] }],
    application_method: {
      type: "percentage",
      target_type: "shipping_methods",
      allocation: "across",
      value: 100,
    },
  },
});
try {
  p = (
    await call(pp, {
      method: "POST",
      token: admin,
      body: {
        revision: p.revision,
        promo_codes: [d.promo_code, shippingPromoCode],
      },
    })
  ).proposition;
  assert.equal(
    p.draft_order.shipping_methods[0].amount,
    18,
    "Underlying calculated shipping is retained",
  );
  assert.equal(
    p.draft_order.shipping_total,
    0,
    "Native shipping promotion removes the charged delivery",
  );
  assert.equal(
    Math.round(p.draft_order.tax_total * 100),
    5760,
    "Native VAT applies after item and shipping discounts",
  );
  assert.equal(
    Math.round(p.draft_order.total * 100),
    34560,
    "Native final discounted TTC",
  );
  const two = p.payment_options.find(
    (o) => o.code === "card_2x",
  ).schedule_preview;
  assert.equal(
    Math.round(two.amount_due_now * 100),
    17280,
    "Financial preview uses final discounted TTC",
  );
  p = (
    await call(pp, {
      method: "POST",
      token: admin,
      body: { revision: p.revision, promo_codes: [] },
    })
  ).proposition;
  assert.equal(
    Math.round(p.draft_order.total * 100),
    40560,
    "Removing both promotions restores native TTC",
  );
} finally {
  if (shippingPromo?.id)
    await call(`/admin/promotions/${shippingPromo.id}`, {
      method: "POST",
      token: admin,
      body: { status: "inactive" },
    });
}
const { promotion: automaticShipping } = await call("/admin/promotions", {
  method: "POST",
  token: admin,
  body: {
    code: `AUTOWEIGHT_${Date.now()}`,
    type: "standard",
    status: "active",
    is_automatic: true,
    rules: [{ attribute: "company_id", operator: "eq", values: [A] }],
    application_method: {
      type: "percentage",
      target_type: "shipping_methods",
      allocation: "across",
      value: 100,
    },
  },
});
try {
  p = (
    await call(pp, {
      method: "POST",
      token: admin,
      body: {
        revision: p.revision,
        items: [{ variant_id: f.variant_id, quantity: 4 }],
      },
    })
  ).proposition;
  assert.equal(
    p.draft_order.shipping_total,
    0,
    "Automatic company shipping promotion applies without explicit codes",
  );
  assert.ok(
    p.draft_order.shipping_methods[0].adjustments.some(
      (a) => a.promotion_id === automaticShipping.id,
    ),
    "Automatic promotion retains native financial attribution",
  );
  const { proposition: otherCompany } = await call(
    `/admin/b2b/companies/${f.company_ids.B}/propositions`,
    {
      method: "POST",
      token: admin,
      status: 201,
      body: {
        customer_id: me.id,
        region_id: f.region_id,
        sales_channel_id: f.sales_channel_id,
        shipping_address_id: d.addresses.B.fr,
        items: [{ variant_id: f.variant_id, quantity: 4 }],
        shipping_option_id: d.weight_shipping_option_id,
      },
    },
  );
  assert.equal(
    otherCompany.draft_order.shipping_total,
    21.6,
    "Company A promotion never applies to B",
  );
} finally {
  await call(`/admin/promotions/${automaticShipping.id}`, {
    method: "POST",
    token: admin,
    body: { status: "inactive" },
  });
}
p = (
  await call(pp, {
    method: "POST",
    token: admin,
    body: {
      revision: p.revision,
      items: [{ variant_id: f.variant_id, quantity: 4 }],
    },
  })
).proposition;
assert.equal(
  Math.round(p.draft_order.total * 100),
  40560,
  "Deactivated automatic promotion is removed natively",
);
const beforeCanceled = structuredClone(p.draft_order);
await call(pp, {
  method: "POST",
  token: admin,
  status: [400, 404],
  body: {
    revision: p.revision,
    items: [{ variant_id: f.variant_id, quantity: 6 }],
    promo_codes: ["NONEXISTENT_ROLLBACK_PROOF"],
  },
});
p = (await call(pp, { token: admin })).proposition;
assert.equal(p.status, "draft", "Failed edit stays unpublished");
assert.equal(
  p.draft_order.items[0].quantity,
  beforeCanceled.items[0].quantity,
  "Canceled native edit preserves confirmed quantity",
);
assert.equal(
  p.draft_order.shipping_methods[0].amount,
  beforeCanceled.shipping_methods[0].amount,
  "Canceled native edit preserves shipping amount",
);
assert.equal(
  p.draft_order.total,
  beforeCanceled.total,
  "Canceled native edit preserves native total",
);
p = (
  await call(pp, {
    method: "POST",
    token: admin,
    body: { revision: p.revision, custom_shipping_amount: 6 },
  })
).proposition;
assert.equal(
  p.draft_order.shipping_methods.length,
  1,
  "Price-only edit retains delivery",
);
assert.equal(
  p.draft_order.shipping_methods[0].shipping_option_id,
  d.weight_shipping_option_id,
  "Price-only edit retains selected option",
);
assert.equal(
  p.draft_order.shipping_methods[0].amount,
  6,
  "Price-only edit negotiates amount",
);
p = (
  await call(pp, {
    method: "POST",
    token: admin,
    body: {
      revision: p.revision,
      shipping_option_id: d.weight_shipping_option_id,
    },
  })
).proposition;
assert.equal(
  p.draft_order.shipping_methods[0].amount,
  18,
  "Automatic reset after price-only edit",
);
p = (
  await call(pp + "/publish", {
    method: "POST",
    token: admin,
    body: { revision: p.revision },
  })
).proposition;
const { versions, rate_card } = await call(
  "/admin/weight-shipping/rate-cards/" + d.rate_card_id,
  { token: admin },
);
const original = rate_card.active_version_id;
const tariff = structuredClone(versions.find((v) => v.id === original).tariff);
tariff.zones.forEach((z) => z.bands.forEach((b) => (b.amount += 5)));
const { version } = await call(
  "/admin/weight-shipping/rate-cards/" + d.rate_card_id + "/versions",
  { method: "POST", token: admin, status: 201, body: tariff },
);
try {
  await call(
    "/admin/weight-shipping/rate-cards/" + d.rate_card_id + "/publish",
    { method: "POST", token: admin, body: { version_id: version.id } },
  );
  const visible = (await call(root + "/propositions/" + p.id, { token: alice }))
    .proposition;
  assert.equal(
    visible.draft_order.shipping_methods[0].amount,
    18,
    "Published offer remains pinned",
  );
  p = (
    await call(pp, {
      method: "POST",
      token: admin,
      body: {
        revision: p.revision,
        items: [{ variant_id: f.variant_id, quantity: 4 }],
      },
    })
  ).proposition;
  assert.equal(
    p.draft_order.shipping_methods[0].amount,
    23,
    "Revised draft uses newly published rate",
  );
} finally {
  await call(
    "/admin/weight-shipping/rate-cards/" + d.rate_card_id + "/publish",
    { method: "POST", token: admin, body: { version_id: original } },
  );
}
console.log(
  `PASS ${checks} HTTP responses: weight/country calculator, native cart/draft recalculation, negotiated override/reset, published pin and new tariff on revision.`,
);
