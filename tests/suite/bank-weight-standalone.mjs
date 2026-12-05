import assert from "node:assert/strict";
import { readFile, writeFile, readdir } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
const [app, output] = process.argv.slice(2);
const fixture = JSON.parse(
  await readFile(path.join(app, ".demo.json"), "utf8"),
);
const require = createRequire(path.join(app, "package.json"));
const absent = [
  "@mantajs/core",
  "@b2b/proposition-management",
  "@b2b/company-payment-options",
  "@b2b/quotation",
  "@b2b/sales-proposals",
  "@b2b/documents",
  "@b2b/purchase-rules",
];
for (const name of absent)
  assert.throws(
    () => require.resolve(name),
    { code: "MODULE_NOT_FOUND" },
    `${name} must be physically unresolvable`,
  );
assert.deepEqual((await readdir(path.join(app, "node_modules/@b2b"))).sort(), [
  "bank-transfer",
  "weight-shipping",
]);
const proof = {
  composition: ["@b2b/bank-transfer", "@b2b/weight-shipping"],
  physically_absent: absent,
  checks: [],
  orders: [],
};
const base = "http://127.0.0.1:9978";
let merchant, alice, bob;
async function api(
  route,
  body,
  auth = merchant,
  {
    status = 200,
    method = body === undefined ? "GET" : "POST",
    binary = false,
  } = {},
) {
  const response = await fetch(base + route, {
    method,
    headers: {
      "content-type": "application/json",
      "x-publishable-api-key": fixture.publishable_key,
      ...(auth ? { authorization: `Bearer ${auth}` } : {}),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const bytes = Buffer.from(await response.arrayBuffer());
  let data;
  try {
    data = JSON.parse(bytes);
  } catch {
    data = { text: bytes.toString().slice(0, 200) };
  }
  proof.checks.push({
    method,
    route,
    status: response.status,
    expected: status,
  });
  await writeFile(output, JSON.stringify(proof, null, 2) + "\n");
  assert.ok(
    [status].flat().includes(response.status),
    `${method} ${route}: ${response.status} ${JSON.stringify(data)}`,
  );
  return binary ? bytes : data;
}
const login = async (kind, account) =>
  (
    await api(
      `/auth/${kind}/emailpass`,
      { email: account.email, password: account.password },
      null,
    )
  ).token;
merchant = await login("user", fixture.merchant);
alice = await login("customer", fixture.alice);
bob = await login("customer", fixture.bob);
assert.ok(merchant && alice && bob);
const tariff = {
  currency_code: "eur",
  is_tax_inclusive: false,
  zones: [
    {
      name: "France synthetic",
      countries: ["fr"],
      bands: [
        { min_weight: 0, max_weight: 3000, amount: 8.5 },
        { min_weight: 3000, max_weight: 5000, amount: 12 },
      ],
    },
  ],
};
const created = await api(
  "/admin/weight-shipping/rate-cards",
  { name: "Standalone native provider pinned tariff", ...tariff },
  merchant,
  { status: 201 },
);
const rate = created.rate_card.id,
  version = created.version.id;
await api(`/admin/weight-shipping/rate-cards/${rate}/publish`, {
  version_id: version,
});
const offered = (
  await api("/admin/fulfillment-providers/weight-shipping_weight/options")
).fulfillment_options;
const selected = offered.find((x) => x.rate_card_id === rate);
assert.ok(
  selected,
  "Published card must be selected from native Fulfillment provider options",
);
const option = (
  await api("/admin/shipping-options", {
    name: "Standalone actual calculated Weight",
    service_zone_id: fixture.service_zone_id,
    shipping_profile_id: fixture.shipping_profile_id,
    provider_id: "weight-shipping_weight",
    price_type: "calculated",
    data: { ...selected, version_id: version },
    prices: [],
    type: {
      label: "Weight",
      description: "Native provider checkout proof",
      code: "standalone-weight",
    },
    rules: [
      { attribute: "enabled_in_store", operator: "eq", value: "true" },
      { attribute: "is_return", operator: "eq", value: "false" },
    ],
  })
).shipping_option;
assert.equal(option.data.rate_card_id, rate);
assert.equal(option.data.version_id, version);
async function cart(optionId, quantity = 4) {
  const address = {
    first_name: "Synthetic",
    last_name: "Customer",
    address_1: "1 Synthetic Street",
    city: "Paris",
    country_code: "fr",
    postal_code: "75001",
    phone: "+33100000000",
  };
  let value = (
    await api(
      "/store/carts",
      {
        region_id: fixture.region_id,
        sales_channel_id: fixture.sales_channel_id,
        email: fixture.alice.email,
        shipping_address: address,
        billing_address: address,
        items: [{ variant_id: fixture.variant_id, quantity }],
      },
      alice,
    )
  ).cart;
  assert.equal(value.customer_id, fixture.alice.id);
  const options = (
    await api(`/store/shipping-options?cart_id=${value.id}`, undefined, alice)
  ).shipping_options;
  assert.ok(
    options.some((x) => x.id === optionId),
    "Native Store lists the provider shipping option",
  );
  value = (
    await api(
      `/store/carts/${value.id}/shipping-methods`,
      { option_id: optionId },
      alice,
    )
  ).cart;
  return value;
}
let weighted = await cart(option.id);
assert.equal(Number(weighted.item_total), 80);
assert.equal(Number(weighted.shipping_total), 12);
assert.equal(Number(weighted.total), 92);
const newTariff = structuredClone(tariff);
newTariff.zones[0].bands[1].amount = 19;
const next = (
  await api(
    `/admin/weight-shipping/rate-cards/${rate}/versions`,
    newTariff,
    merchant,
    { status: 201 },
  )
).version;
await api(`/admin/weight-shipping/rate-cards/${rate}/publish`, {
  version_id: next.id,
});
weighted = (
  await api(
    `/store/carts/${weighted.id}/shipping-methods`,
    { option_id: option.id },
    alice,
  )
).cart;
assert.equal(
  Number(weighted.shipping_total),
  12,
  "Explicit persisted native option pin preserves v1 while active v2 costs19",
);
const collection = (
  await api("/store/payment-collections", { cart_id: weighted.id }, alice)
).payment_collection;
await api(
  `/store/payment-collections/${collection.id}/payment-sessions`,
  { provider_id: "pp_system_default" },
  alice,
);
const completed = await api(`/store/carts/${weighted.id}/complete`, {}, alice);
assert.equal(completed.type, "order");
const weightId = completed.order.id;
assert.ok(weightId);
const weightOrder = (
  await api(
    `/admin/orders/${weightId}?fields=+shipping_total,+item_total,+total,*shipping_methods,*items`,
  )
).order;
assert.equal(Number(weightOrder.shipping_total), 12);
assert.equal(Number(weightOrder.item_total), 80);
assert.equal(Number(weightOrder.total), 92);
assert.ok(
  weightOrder.shipping_methods.some(
    (x) => x.shipping_option_id === option.id && Number(x.amount) === 12,
  ),
);
const again = await api(`/store/carts/${weighted.id}/complete`, {}, alice);
assert.equal(again.order.id, weightId);
proof.orders.push({
  kind: "native_weight_system_payment",
  id: weightId,
  cart_id: weighted.id,
  provider_id: "weight-shipping_weight",
  shipping_option_id: option.id,
  rate_card_id: rate,
  pinned_version_id: version,
  new_active_version_id: next.id,
  product_weight_grams: 1000,
  quantity: 4,
  total_weight_grams: 4000,
  item_total: 80,
  shipping_total: 12,
  total: 92,
});
await api("/admin/bank-transfer-settings", {
  enabled: true,
  proof_required: true,
  instructions: "Synthetic standalone bank; no real transfers",
});
const bankCart = await cart(fixture.manual_shipping_option_id, 2);
const bankCartPath = `/store/bank-transfers/carts/${bankCart.id}`;
const pdf = Buffer.from("%PDF-1.4\nSynthetic standalone proof only\n%%EOF");
await api(
  `${bankCartPath}/proof`,
  { filename: "synthetic-proof.pdf", content_base64: pdf.toString("base64") },
  alice,
  { status: 201 },
);
await api(`${bankCartPath}/payment-session`, {}, alice);
const committed = await api(`/store/carts/${bankCart.id}/complete`, {}, alice);
assert.equal(committed.type, "order");
const bankId = committed.order.id;
const adminBank = `/admin/bank-transfers/orders/${bankId}`,
  storeBank = `/store/bank-transfers/orders/${bankId}`;
let state = await api(storeBank, undefined, alice);
assert.ok(state.bank_transfer?.committed);
const uploaded = state.proofs[0];
assert.ok(uploaded?.id);
assert.equal(Number(state.order.total), 40);
const beforeFundsReplay = await api(
  `/store/carts/${bankCart.id}/complete`,
  {},
  alice,
);
assert.equal(
  beforeFundsReplay.order.id,
  bankId,
  "Active Bank checkout retry returns the original Order before funds",
);
await api(storeBank, undefined, bob, { status: [403, 404] });
await api(`${storeBank}/proof/${uploaded.id}/download`, undefined, bob, {
  status: [403, 404],
});
await api(`${storeBank}/proof/${uploaded.id}/download`, undefined, null, {
  status: [401, 403],
});
assert.deepEqual(
  await api(`${storeBank}/proof/${uploaded.id}/download`, undefined, alice, {
    binary: true,
  }),
  pdf,
);
assert.deepEqual(
  await api(`${adminBank}/proof/${uploaded.id}/download`, undefined, merchant, {
    binary: true,
  }),
  pdf,
);
const before = (
  await api(
    `/admin/orders/${bankId}?fields=+payment_status,*payment_collections,*payment_collections.payments,*payment_collections.payments.captures`,
  )
).order;
assert.equal(
  before.payment_collections
    .flatMap((x) => x.payments ?? [])
    .flatMap((x) => x.captures ?? []).length,
  0,
  "Commitment and proof do not record funds",
);
await api(`${adminBank}/review`, {
  action: "approve",
  reason: "Synthetic merchant inspected local proof",
});
const funds = {
  amount: 40,
  reference: "SYNTHETIC-NO-REAL-TRANSFER",
  idempotency_key: "standalone-receipt-once",
};
const receipt = await api(`${adminBank}/receipts`, funds);
const replay = await api(`${adminBank}/receipts`, funds);
assert.equal(receipt.receipt.id, replay.receipt.id);
assert.equal(receipt.receipt.status, "recorded");
await api(`${adminBank}/receipts`, { ...funds, amount: 39 }, merchant, {
  status: [400, 409, 422],
});
const paid = (
  await api(
    `/admin/orders/${bankId}?fields=+payment_status,*payment_collections,*payment_collections.payments,*payment_collections.payments.captures`,
  )
).order;
const captures = paid.payment_collections
  .flatMap((x) => x.payments ?? [])
  .flatMap((x) => x.captures ?? []);
assert.equal(captures.length, 1);
assert.equal(Number(captures[0].amount), 40);
const terminalNative = await api(
  `/store/carts/${bankCart.id}/complete`,
  {},
  alice,
  { status: 400 },
);
assert.equal(terminalNative.type, "invalid_data");
assert.match(
  terminalNative.message,
  /Payment sessions are required to complete cart/,
);
const recovered = await api(bankCartPath, undefined, alice);
assert.equal(
  recovered.order.id,
  bankId,
  "Documented Bank cart recovery resolves the original terminal Order with ownership",
);
const terminalOrder = (
  await api(
    `/admin/orders/${bankId}?fields=+payment_status,*payment_collections,*payment_collections.payments,*payment_collections.payments.captures`,
  )
).order;
const terminalCaptures = terminalOrder.payment_collections
  .flatMap((x) => x.payments ?? [])
  .flatMap((x) => x.captures ?? []);
assert.equal(terminalCaptures.length, 1);
assert.equal(terminalCaptures[0].id, captures[0].id);
proof.native_post_receipt_complete = {
  status: 400,
  type: terminalNative.type,
  message: terminalNative.message,
  reason:
    "After receipt the original Bank collection/session is canceled; native 2.23 completion validates sessions. Bank GET cart is the documented terminal Order recovery; no native POST success after funds is claimed",
  recovery_status: 200,
  recovered_order_id: recovered.order.id,
};
proof.orders.push({
  kind: "native_bank_manual_shipping",
  id: bankId,
  cart_id: bankCart.id,
  proof_id: uploaded.id,
  receipt_id: receipt.receipt.id,
  capture_id: captures[0].id,
  total: 40,
  owner_customer_id: fixture.alice.id,
  denied_customer_id: fixture.bob.id,
});
proof.status = "passed";
proof.bank_proof_storage =
  "actual private Bank database base64 API; not File SDK";
proof.membership_revocation =
  "not applicable: no company membership/Core installed; ownership checked with two current native Customer sessions";
await writeFile(output, JSON.stringify(proof, null, 2) + "\n");
console.log(
  `PASS physical no-Core Bank+Weight: ${proof.checks.length} real HTTP responses; native Weight Order and Bank receipt/capture once`,
);
