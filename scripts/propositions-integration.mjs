import assert from "node:assert/strict";

// Sequential synthetic fixture acceptance. Do not run beside another suite that changes A's access/policy.
const base = process.env.BACKEND_URL || "http://127.0.0.1:9101";
assert.match(base, /^http:\/\/(127\.0\.0\.1|localhost):\d+$/);
let key, merchant, alice;
let checks = 0;
async function request(
  path,
  { method = "GET", body, auth = merchant, status = 200 } = {},
) {
  const response = await fetch(base + path, {
    method,
    headers: {
      "content-type": "application/json",
      ...(key ? { "x-publishable-api-key": key } : {}),
      ...(auth ? { authorization: `Bearer ${auth}` } : {}),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    cache: "no-store",
  });
  const payload =
    response.status === 204 ? null : await response.json().catch(() => null);
  assert.ok(
    [status].flat().includes(response.status),
    `${method} ${path}: ${response.status} ${JSON.stringify(payload).slice(0, 700)}`,
  );
  if (path.startsWith("/store/b2b/") && response.ok)
    assert.match(response.headers.get("cache-control") || "", /no-store/);
  checks++;
  return payload;
}
const deny = (path, options = {}) =>
  request(path, { ...options, status: [401, 403, 404] });
const invalid = (path, options = {}) =>
  request(path, { ...options, status: [400, 403, 409, 422] });
const config = await request("/demo/config", { auth: null });
const fixture = config.proposition_demo;
assert.ok(
  fixture?.region_id && fixture.extra_variant_id && fixture.shipping_option_id,
  "Run the proposition fixture seed before this acceptance suite",
);
key = config.publishable_key;
merchant = (
  await request("/auth/user/emailpass", {
    method: "POST",
    auth: null,
    body: { email: "demo-admin@example.test", password: "DemoAdmin!2026" },
  })
).token;
alice = (
  await request("/auth/customer/emailpass", {
    method: "POST",
    auth: null,
    body: config.alice,
  })
).token;
const bob = (
  await request("/auth/customer/emailpass", {
    method: "POST",
    auth: null,
    body: { email: "bob@example.test", password: "BobDemo!2026" },
  })
).token;
const { customer } = await request("/store/customers/me", { auth: alice });
const { A, B } = config.company_ids;
const companyPath = (company, admin = false) =>
  `/${admin ? "admin" : "store"}/b2b/companies/${company}`;
const collection = (company = A, admin = false) =>
  `${companyPath(company, admin)}/propositions`;
const path = (proposal, admin = false, company = proposal.company_id) =>
  `${collection(company, admin)}/${proposal.id}`;
const optionsPath = (company, admin = false) =>
  `${companyPath(company, admin)}/payment-options`;
const get = async (proposal, admin = true, overrides = {}) =>
  (
    await request(path(proposal, admin), {
      auth: admin ? merchant : alice,
      ...overrides,
    })
  ).proposition;
const restoreBuyer = () =>
  request(`${companyPath(A, true)}/buyers`, {
    method: "POST",
    status: 201,
    body: { customer_id: customer.id },
  });
await restoreBuyer();
const originalA = await request(optionsPath(A, true));
const originalB = await request(optionsPath(B, true));
const setOptions = (company, methods) =>
  request(optionsPath(company, true), { method: "POST", body: { methods } });
const card = originalA.payment_options.find((option) => option.code === "card");
const bank = originalA.payment_options.find(
  (option) => option.code === "bank_transfer",
);
assert.ok(card && bank, "Seed A's card and bank options first");
const numeric = (value) => Number(value);
const close = (actual, expected, label) =>
  assert.ok(
    Math.abs(numeric(actual) - expected) < 0.000001,
    `${label}: expected ${expected}, got ${actual}`,
  );
function assertDraft(
  proposal,
  {
    unit = 80,
    quantity = 1,
    shipping = 12,
    discount = 0,
    tax,
    total,
    count = 1,
  } = {},
) {
  const order = proposal.draft_order;
  assert.ok(
    order && order.items,
    "Proposition exposes the actual native draft projection",
  );
  assert.equal(order.items.length, count);
  close(order.items[0].unit_price, unit, "native unit price");
  close(order.items[0].quantity, quantity, "native item quantity");
  if (shipping !== undefined)
    close(
      order.shipping_subtotal ?? order.shipping_total,
      shipping,
      "shipping before tax",
    );
  close(order.discount_total, discount, "native promotion total");
  if (tax !== undefined) close(order.tax_total, tax, "native tax total");
  if (total !== undefined) close(order.total, total, "native grand total");
}
async function create(company = A, overrides = {}) {
  return (
    await request(collection(company, true), {
      method: "POST",
      status: 201,
      body: {
        customer_id: customer.id,
        region_id: fixture.region_id,
        sales_channel_id: fixture.sales_channel_id,
        shipping_address_id: fixture.addresses[company === A ? "A" : "B"].fr,
        items: [{ variant_id: fixture.variant_id, quantity: 1 }],
        shipping_option_id: fixture.shipping_option_id,
        ...overrides,
      },
    })
  ).proposition;
}
async function publish(proposal) {
  return (
    await request(`${path(proposal, true)}/publish`, {
      method: "POST",
      body: { revision: proposal.revision },
    })
  ).proposition;
}
async function edit(proposal, changes) {
  return (
    await request(path(proposal, true), {
      method: "POST",
      body: { revision: proposal.revision, ...changes },
    })
  ).proposition;
}
const confirm = (
  proposal,
  payment_code = "card",
  outcome = "approved",
  overrides = {},
) =>
  request(`${path(proposal)}/confirm`, {
    method: "POST",
    auth: alice,
    body: {
      revision: proposal.revision,
      payment_code,
      ...(payment_code === "card" ? { payment_data: { outcome } } : {}),
    },
    ...overrides,
  });
const nativeDraft = async (proposal) =>
  (
    await request(
      `/admin/draft-orders/${proposal.draft_order_id}?fields=%2Bis_draft_order`,
    )
  ).draft_order;
const nativeOrder = async (id) =>
  (
    await request(
      `/admin/orders/${id}?fields=%2Bis_draft_order,%2Bpayment_status,*payment_collections,*payment_collections.payment_sessions`,
    )
  ).order;
try {
  assert.deepEqual(
    new Set(
      (await request(optionsPath(A), { auth: alice })).payment_options.map(
        (o) => o.code,
      ),
    ),
    new Set(originalA.payment_options.map((o) => o.code)),
  );
  assert.deepEqual(
    (await request(optionsPath(B), { auth: alice })).payment_options.map(
      (o) => o.code,
    ),
    ["card"],
  );
  await deny(optionsPath(A), { auth: bob });
  await deny(optionsPath(A, true), { auth: alice });
  await invalid(optionsPath(A, true), {
    method: "POST",
    body: { methods: [{ ...card, provider_id: "pp_does_not_exist" }] },
  });
  await invalid(optionsPath(A, true), {
    method: "POST",
    body: { methods: [card, card] },
  });

  // The full Alice commercial review loop, preserving the same native draft ID.
  let proposal = await create();
  assert.equal(proposal.status, "draft");
  assertDraft(proposal, { tax: 18.4, total: 110.4 });
  await deny(path(proposal), { auth: alice });
  assert.ok(
    !(await request(collection(), { auth: alice })).propositions.some(
      (p) => p.id === proposal.id,
    ),
    "Private draft is absent from Alice's list",
  );
  proposal = await publish(proposal);
  const revisionOne = proposal.revision;
  assert.equal(proposal.status, "published");
  const visible = await get(proposal, false);
  assert.equal(visible.revision, revisionOne);
  assertDraft(visible, { tax: 18.4, total: 110.4 });
  assert.equal(
    JSON.stringify(visible.draft_order).includes("internal_note"),
    false,
    "Customer projection cannot include merchant notes",
  );
  await deny(path(proposal, false, B), { auth: alice });
  await deny(path(proposal), { auth: bob });
  await deny(`${path(proposal)}/confirm`, {
    auth: bob,
    method: "POST",
    body: { revision: proposal.revision, payment_code: "card" },
  });
  await deny(
    `/admin/draft-orders/${proposal.draft_order_id}/convert-to-order`,
    { method: "POST", body: {} },
  );
  await deny(`/admin/draft-orders/${proposal.draft_order_id}`, {
    method: "POST",
    body: { email: "bypass@example.test" },
  });
  await deny(`/store/orders/${proposal.draft_order_id}`, { auth: alice });
  const draftPaymentCollections = (await nativeOrder(proposal.draft_order_id))
    .payment_collections;
  assert.ok(draftPaymentCollections?.length);
  await deny(
    `/admin/payment-collections/${draftPaymentCollections[0].id}/payment-sessions`,
    { method: "POST", body: { provider_id: card.provider_id } },
  );
  const message =
    "Please prepare two bags and apply our agreed ten percent promotion.";
  proposal = (
    await request(`${path(proposal)}/request-change`, {
      method: "POST",
      auth: alice,
      body: { revision: proposal.revision, message },
    })
  ).proposition;
  assert.equal(proposal.status, "changes_requested");
  assert.ok(
    JSON.stringify(proposal.history).includes(message),
    "Change request text is retained in history",
  );
  await invalid(`${path(proposal)}/confirm`, {
    method: "POST",
    auth: alice,
    body: { revision: proposal.revision, payment_code: "card" },
  });
  proposal = await edit(proposal, {
    items: [{ variant_id: fixture.variant_id, quantity: 2 }],
    promo_codes: [fixture.promo_code],
  });
  assert.equal(proposal.status, "draft");
  assert.ok(proposal.revision > revisionOne);
  close(
    proposal.draft_order.items
      .flatMap((item) => item.adjustments)
      .reduce((sum, adjustment) => sum + Number(adjustment.amount), 0),
    16,
    "Native promotion adjustments before tax",
  );
  assertDraft(proposal, {
    quantity: 2,
    discount: 19.2,
    tax: 31.2,
    total: 187.2,
  });
  await deny(path(proposal), { auth: alice });
  proposal = await publish(proposal);
  await invalid(`${path(proposal)}/confirm`, {
    method: "POST",
    auth: alice,
    body: { revision: revisionOne, payment_code: "card" },
  });
  await confirm(proposal, "card", "declined", { status: [400, 402, 409, 422] });
  assert.equal(
    (await get(proposal)).status,
    "published",
    "Declined card leaves proposition available for retry",
  );
  assert.equal(
    (await nativeDraft(proposal)).is_draft_order,
    true,
    "Declined card cannot convert the draft",
  );
  const confirmed = await confirm(proposal);
  assert.equal(confirmed.proposition.status, "confirmed");
  assert.equal(confirmed.order.id, proposal.draft_order_id);
  const cardOrder = await nativeOrder(confirmed.order.id);
  assert.equal(cardOrder.is_draft_order, false);
  assert.ok(
    ["authorized", "captured"].includes(cardOrder.payment_status),
    `Card order payment state ${cardOrder.payment_status}`,
  );
  const retried = await confirm(proposal);
  assert.equal(
    retried.order.id,
    confirmed.order.id,
    "Retry returns the same confirmed order",
  );
  await deny(`/store/orders/${confirmed.order.id}`, { auth: alice });
  assert.equal(
    (
      await request(`${companyPath(A)}/orders/${confirmed.order.id}`, {
        auth: alice,
      })
    ).order.id,
    confirmed.order.id,
  );
  assert.ok(
    !(await request(`/store/orders?id=${confirmed.order.id}`, { auth: alice }))
      .orders.length,
    "Company order is absent from personal history",
  );
  assert.ok(
    cardOrder.payment_collections?.length,
    "Real native order has a payment collection",
  );
  const pc = cardOrder.payment_collections[0];
  await deny(`/store/payment-collections/${pc.id}/payment-sessions`, {
    auth: alice,
    method: "POST",
    body: { provider_id: card.provider_id },
  });
  await deny(
    `/store/payment-collections/${pc.id.replace(/^p/, "%70")}/payment-sessions`,
    { auth: alice, method: "POST", body: { provider_id: card.provider_id } },
  );

  // Full replacement proves add/remove, quantity, negotiated prices, promotion removal,
  // shipping override and recomputation, and company-owned address changes.
  let editable = await create();
  editable = await edit(editable, {
    items: [
      { variant_id: fixture.variant_id, quantity: 3, unit_price: 75 },
      { variant_id: fixture.extra_variant_id, quantity: 1 },
    ],
    promo_codes: [fixture.promo_code],
  });
  assert.equal(
    editable.draft_order.items.length,
    2,
    "A second native variant can be added",
  );
  assert.ok(
    editable.draft_order.items.some(
      (i) => i.variant_id === fixture.extra_variant_id,
    ),
  );
  const negotiated = editable.draft_order.items.find(
    (i) => i.variant_id === fixture.variant_id,
  );
  close(negotiated.unit_price, 75, "merchant negotiated price");
  close(negotiated.quantity, 3, "merchant quantity update");
  assert.ok(editable.draft_order.discount_total > 0);
  editable = await edit(editable, {
    items: [{ variant_id: fixture.variant_id, quantity: 2, unit_price: 75 }],
    promo_codes: [],
    custom_shipping_amount: 7,
    shipping_option_id: fixture.shipping_option_id,
  });
  assertDraft(editable, {
    unit: 75,
    quantity: 2,
    shipping: 7,
    discount: 0,
    tax: 31.4,
    total: 188.4,
  });
  editable = await edit(editable, {
    shipping_option_id: fixture.shipping_option_id,
  });
  assertDraft(editable, {
    unit: 75,
    quantity: 2,
    shipping: 12,
    tax: 32.4,
    total: 194.4,
  });
  editable = await edit(editable, { shipping_option_id: null });
  assert.equal(
    editable.draft_order.shipping_methods.length,
    0,
    "Shipping method can be removed before republication",
  );
  assertDraft(editable, {
    unit: 75,
    quantity: 2,
    shipping: 0,
    tax: 30,
    total: 180,
  });
  editable = await edit(editable, {
    shipping_option_id: fixture.shipping_option_id,
    shipping_address_id: fixture.addresses.A.de,
  });
  assert.equal(editable.draft_order.shipping_address.country_code, "de");
  assertDraft(editable, {
    unit: 75,
    quantity: 2,
    shipping: 12,
    tax: 0,
    total: 162,
  });
  assert.ok(
    editable.draft_order.items
      .flatMap((i) => i.tax_lines)
      .some((line) => line.code === "DEMO_INTRA_EU"),
    "Exemption is represented by native tax lines",
  );
  editable = await edit(editable, {
    shipping_address_id: fixture.addresses.A.us,
  });
  assert.equal(editable.draft_order.shipping_address.country_code, "us");
  assertDraft(editable, { unit: 75, quantity: 2, tax: 0, total: 162 });
  assert.ok(
    editable.draft_order.items
      .flatMap((i) => i.tax_lines)
      .some((line) => line.code === "DEMO_EXPORT"),
  );
  const invalidVat = await create(B, {
    shipping_address_id: fixture.addresses.B.de,
  });
  assertDraft(invalidVat, { unit: 65, tax: 15.4, total: 92.4 });
  const cardOnlyCompany = await publish(invalidVat);
  await invalid(`${path(cardOnlyCompany)}/confirm`, {
    method: "POST",
    auth: alice,
    body: { revision: cardOnlyCompany.revision, payment_code: "bank_transfer" },
  });
  assert.equal(
    (await nativeDraft(cardOnlyCompany)).is_draft_order,
    true,
    "Company B cannot use A's bank option",
  );
  await invalid(path(editable, true), {
    method: "POST",
    body: {
      revision: editable.revision,
      shipping_address_id: fixture.addresses.B.fr,
    },
  });
  const staleEdit = editable.revision - 1;
  await invalid(path(editable, true), {
    method: "POST",
    body: {
      revision: staleEdit,
      items: [{ variant_id: fixture.variant_id, quantity: 99 }],
    },
  });

  // Company policies are checked when committing, not only when the UI lists choices.
  let bankProposal = await publish(await create());
  await setOptions(A, [card]);
  await invalid(`${path(bankProposal)}/confirm`, {
    method: "POST",
    auth: alice,
    body: { revision: bankProposal.revision, payment_code: "bank_transfer" },
  });
  assert.equal((await nativeDraft(bankProposal)).is_draft_order, true);
  await setOptions(A, originalA.payment_options);
  const bankConfirmed = await confirm(bankProposal, "bank_transfer");
  assert.equal(bankConfirmed.proposition.status, "confirmed");
  assert.equal(bankConfirmed.proposition.payment_code, "bank_transfer");
  assert.equal(bankConfirmed.order.id, bankProposal.draft_order_id);
  const bankOrder = await nativeOrder(bankConfirmed.order.id);
  assert.equal(bankOrder.is_draft_order, false);
  assert.ok(
    !["authorized", "captured"].includes(bankOrder.payment_status),
    "Bank order must not claim funds were received",
  );
  assert.ok(
    bankOrder.payment_collections
      .flatMap((c) => c.payment_sessions || [])
      .some((session) => session.status === "pending_authorization"),
    "Bank session is natively pending_authorization",
  );

  // Two concurrent finalization requests still convert precisely one native draft.
  let concurrent = await publish(await create());
  const attempts = await Promise.all([
    confirm(concurrent),
    confirm(concurrent),
  ]);
  assert.deepEqual(
    new Set(attempts.map((attempt) => attempt.order.id)),
    new Set([concurrent.draft_order_id]),
  );
  const orders = (await request(`${companyPath(A)}/orders`, { auth: alice }))
    .orders;
  assert.equal(
    orders.filter((order) => order.id === concurrent.draft_order_id).length,
    1,
  );

  // Withdrawal and revocation cannot be circumvented by a previously opened page.
  let withdrawn = await publish(await create());
  withdrawn = (
    await request(`${path(withdrawn, true)}/withdraw`, {
      method: "POST",
      body: { revision: withdrawn.revision },
    })
  ).proposition;
  assert.equal(withdrawn.status, "withdrawn");
  await invalid(`${path(withdrawn)}/confirm`, {
    method: "POST",
    auth: alice,
    body: { revision: withdrawn.revision, payment_code: "card" },
  });
  const revoked = await publish(await create());
  await request(`${companyPath(A, true)}/buyers/${customer.id}`, {
    method: "DELETE",
    status: 204,
  });
  await deny(path(revoked), { auth: alice });
  await deny(`${path(revoked)}/confirm`, {
    method: "POST",
    auth: alice,
    body: { revision: revoked.revision, payment_code: "card" },
  });
  await deny(`/store/orders/${confirmed.order.id.replace(/^o/, "%6f")}`, {
    auth: alice,
  });
  assert.ok((await request(collection(B), { auth: alice })).propositions);
  assert.equal((await nativeDraft(revoked)).is_draft_order, true);
  console.log(
    `PASS ${checks} real HTTP responses: proposition review/revision, card decline/retry, deferred bank, native tax/promotion/shipping, line changes, isolation, policy and revocation, idempotency/concurrency.`,
  );
} finally {
  await setOptions(A, originalA.payment_options);
  await setOptions(B, originalB.payment_options);
  await restoreBuyer();
}
