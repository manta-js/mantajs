import assert from "node:assert/strict";

// Uses synthetic local demo data. Run sequentially: settings and A's policy are restored.
const base = process.env.BACKEND_URL || "http://127.0.0.1:9101";
assert.match(base, /^http:\/\/(127\.0\.0\.1|localhost):\d+$/);
let key,
  merchant,
  alice,
  checks = 0;
async function request(
  path,
  { method = "GET", body, auth = merchant, status = 200, binary = false } = {},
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
  const bytes =
    binary && response.ok ? Buffer.from(await response.arrayBuffer()) : null;
  const data =
    bytes ||
    (response.status === 204 ? null : await response.json().catch(() => null));
  assert.ok(
    [status].flat().includes(response.status),
    `${method} ${path}: ${response.status} ${JSON.stringify(data).slice(0, 700)}`,
  );
  if (path.includes("/b2b/") && response.ok)
    assert.match(response.headers.get("cache-control") || "", /no-store/);
  checks++;
  return data;
}
const post = (path, body = {}, options = {}) =>
  request(path, { method: "POST", body, ...options });
const denied = (path, options = {}) =>
  request(path, { ...options, status: [401, 403, 404] });
const invalid = (path, options = {}) =>
  request(path, { ...options, status: [400, 403, 409, 422] });
const quoteOf = (response) => response.quote || response.proposition;
const cents = (value) => Math.round(Number(value) * 100);
const config = await request("/demo/config", { auth: null });
key = config.publishable_key;
merchant = (
  await post(
    "/auth/user/emailpass",
    { email: "demo-admin@example.test", password: "DemoAdmin!2026" },
    { auth: null },
  )
).token;
alice = (await post("/auth/customer/emailpass", config.alice, { auth: null }))
  .token;
const bob = (
  await post(
    "/auth/customer/emailpass",
    { email: "bob@example.test", password: "BobDemo!2026" },
    { auth: null },
  )
).token;
const buyer = (await request("/store/customers/me", { auth: alice })).customer;
const { A, B } = config.company_ids;
const fixture = config.proposition_demo;
assert.ok(
  fixture?.weight_shipping_option_id,
  "Seed native shipping and quotes first",
);
const company = (admin = false, cid = A) =>
  `/${admin ? "admin" : "store"}/b2b/companies/${cid}`;
const quotes = (admin = false) => `${company(admin)}/quotes`;
const quotePath = (p, admin = false) => `${quotes(admin)}/${p.id}`;
const proofPath = (p, admin = false, cid = A) =>
  `${company(admin, cid)}/orders/${p.draft_order_id}/bank-transfer-proof`;
const reviewPath = (p) =>
  `${company(true)}/orders/${p.draft_order_id}/bank-transfer-review`;
const schedulePath = (p, admin = false) =>
  `${company(admin)}/orders/${p.draft_order_id}/payment-schedule`;
const settingsPath = "/admin/b2b/bank-transfer-settings";
const quoteSettingsPath = "/admin/b2b/quote-settings";
const policyPath = `${company(true)}/payment-options`;
const originalSettings = (await request(settingsPath)).bank_transfer_settings;
const originalQuoteSettings = (await request(quoteSettingsPath)).quote_settings;
const originalPolicy = await request(policyPath);
const originalProviders = (
  await request(
    `/admin/regions/${fixture.region_id}?fields=id,*payment_providers`,
  )
).region.payment_providers.map((p) => p.id);
const defaults = {
  enabled: true,
  proof_required: false,
  acceptance: "customer",
  release: "funds",
  instructions:
    "Compte bancaire fictif : ne pas effectuer de virement réel. Référence : numéro de commande.",
};
const setSettings = async (overrides = {}) =>
  (await post(settingsPath, { ...defaults, ...overrides }))
    .bank_transfer_settings;
const getQuote = async (p) =>
  quoteOf(await request(quotePath(p), { auth: alice }));
const nativeOrder = async (p) => {
  const fields = encodeURIComponent(
    "+is_draft_order,+payment_status,*items,*fulfillments,*payment_collections,*payment_collections.payment_sessions,*payment_collections.payments,*payment_collections.payments.captures",
  );
  const response = await request(
    `/admin/b2b/orders/${p.draft_order_id}?fields=${fields}`,
    { status: [200, 404] },
  );
  if (response.order) return response.order;
  const draft = await request(
    `/admin/b2b/draft-orders/${p.draft_order_id}?fields=${fields}`,
  );
  assert.ok(
    draft.draft_order,
    "Company Draft must be fetched from its dedicated B2B endpoint",
  );
  return draft.draft_order;
};
const createPublished = async () => {
  const draft = quoteOf(
    await post(
      quotes(true),
      {
        customer_id: buyer.id,
        email: "synthetic-bank-checkout@example.test",
        shipping_phone: "+33100000000",
        region_id: fixture.region_id,
        sales_channel_id: fixture.sales_channel_id,
        shipping_address_id: fixture.addresses.A.fr,
        items: [{ variant_id: fixture.variant_id, quantity: 1 }],
        shipping_option_id: fixture.weight_shipping_option_id,
      },
      { status: 201 },
    ),
  );
  return getQuote(
    quoteOf(
      await post(`${quotePath(draft, true)}/publish`, {
        revision: draft.revision,
      }),
    ),
  );
};
const confirm = (p, options = {}) =>
  post(
    `${quotePath(p)}/confirm`,
    {
      revision: p.revision,
      payment_code: "bank_workflow",
      payment_policy_version: p.payment_policy_version,
    },
    { auth: alice, ...options },
  );
const pdf = Buffer.from(
  "%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n",
);
const upload = (p, options = {}) =>
  post(
    proofPath(p),
    { filename: "preuve-virement.pdf", content_base64: pdf.toString("base64") },
    { auth: alice, status: 201, ...options },
  );
const bankState = async (p) => (await getQuote(p)).bank_transfer_state;
async function assertUnpaidOrder(p) {
  const order = await nativeOrder(p);
  assert.equal(
    order.is_draft_order,
    false,
    "Customer commitment creates a real native order",
  );
  assert.notEqual(order.status, "draft");
  const schedule = await request(schedulePath(p), { auth: alice });
  assert.equal(
    cents(schedule.totals.paid),
    0,
    "Proof and approval never fabricate received money",
  );
  assert.equal(cents(schedule.totals.remaining), cents(schedule.totals.total));
  const captures = (order.payment_collections || [])
    .flatMap((c) => c.payments || [])
    .flatMap((p) => p.captures || []);
  assert.equal(
    captures.length,
    0,
    "Native payment has no capture before receipt recording",
  );
  return schedule;
}
async function assertPreparationBlocked(p) {
  const before = (await nativeOrder(p)).fulfillments || [];
  const result = await invalid(
    `/admin/b2b/orders/${p.draft_order_id}/fulfillments`,
    {
      method: "POST",
      body: {
        items: [{ id: (await nativeOrder(p)).items[0].id, quantity: 1 }],
      },
    },
  );
  assert.match(
    result.message || "",
    /bank|virement|justificatif|fund|fond|accept|valid|pr[eé]par|receipt|settled|awaiting merchant approval|proof rejected/i,
    "The bank workflow must reject before native fulfillment execution",
  );
  assert.deepEqual(
    (await nativeOrder(p)).fulfillments || [],
    before,
    "A rejected preparation creates no native Fulfillment",
  );
}
async function fulfillReleased(p) {
  const native = await nativeOrder(p);
  const locations = (await request("/admin/stock-locations?limit=100"))
    .stock_locations;
  const result = await post(
    `/admin/b2b/orders/${p.draft_order_id}/fulfillments?fields=*fulfillments,*fulfillments.items`,
    {
      items: [{ id: native.items[0].id, quantity: 1 }],
      location_id: locations[0].id,
      shipping_option_id: fixture.weight_shipping_option_id,
      no_notification: true,
    },
  );
  assert.equal(
    result.order.fulfillments.length,
    1,
    "Native fulfillment succeeds only after commercial/funds release",
  );
}
async function recordReceipt(p, amount, suffix) {
  const schedule = await request(schedulePath(p, true));
  await post(
    `${schedulePath(p, true)}/installments/${schedule.installments[0].id}/record-payment`,
    {
      amount,
      reference: `VIREMENT-FICTIF-${suffix}`,
      idempotency_key: `bank-proof:${p.draft_order_id}:${suffix}`,
    },
  );
  return post(`${schedulePath(p, true)}/reconcile`);
}
try {
  await post(`/admin/regions/${fixture.region_id}`, {
    payment_providers: [
      ...new Set([...originalProviders, "pp_bank-transfer_bank"]),
    ],
  });
  await post(
    `${company(true)}/buyers`,
    { customer_id: buyer.id },
    { status: 201 },
  );
  await post(quoteSettingsPath, {
    ...originalQuoteSettings,
    merchant_initiated: true,
  });
  const oldMethods = originalPolicy.company_methods || [];
  await post(policyPath, {
    methods: [
      ...oldMethods.filter((m) => m.code !== "bank_workflow"),
      {
        code: "bank_workflow",
        label: "Virement avec contrôle du marchand",
        provider_id: "pp_bank-transfer_bank",
        kind: "deferred",
        terms: {
          confirmation: "commitment",
          release: "commitment",
          installments: [
            { code: "all", share: 1, due: { event: "confirmation" } },
          ],
        },
      },
    ],
  });

  // The independent provider also serves native company carts without a quote.
  await setSettings({
    proof_required: true,
    acceptance: "merchant",
    release: "accepted",
  });
  const businessMethods = (await request(policyPath)).company_methods;
  await post(policyPath, {
    methods: [
      ...businessMethods,
      {
        code: "bank_cart",
        label: "Virement panier",
        provider_id: "pp_bank-transfer_bank",
        kind: "immediate",
      },
    ],
  });
  const cartBase = `${company()}/carts`;
  let cart = (
    await post(
      cartBase,
      {
        region_id: fixture.region_id,
        sales_channel_id: fixture.sales_channel_id,
        address_id: fixture.addresses.A.fr,
        email: "synthetic-bank-checkout@example.test",
        shipping_address: { phone: "+33100000000" },
      },
      { auth: alice, status: 201 },
    )
  ).cart;
  const businessCart = `${cartBase}/${cart.id}`;
  cart = (
    await post(
      `${businessCart}/line-items`,
      { variant_id: fixture.variant_id, quantity: 1 },
      { auth: alice },
    )
  ).cart;
  await post(
    `${businessCart}/shipping-methods`,
    { option_id: fixture.weight_shipping_option_id },
    { auth: alice },
  );
  cart = (
    await post(
      `${businessCart}/payment-sessions`,
      { provider_id: "pp_bank-transfer_bank" },
      { auth: alice },
    )
  ).cart;
  assert.ok(
    cart.payment_collection.payment_sessions.some(
      (s) => s.data.instructions === defaults.instructions,
    ),
  );
  await invalid(`${businessCart}/complete`, {
    method: "POST",
    body: {},
    auth: alice,
  });
  const cartProof = (
    await post(
      `${businessCart}/bank-transfer-proof`,
      {
        filename: "preuve-panier.pdf",
        content_base64: pdf.toString("base64"),
      },
      { auth: alice, status: 201 },
    )
  ).proof;
  await denied(`${businessCart}/bank-transfer-proof`, { auth: bob });
  await invalid(
    `/store/bank-transfers/carts/${cart.id}/proof/${cartProof.id}/download`,
    { auth: alice },
  );
  const overlapping = await Promise.all([
    post(`${businessCart}/complete`, {}, { auth: alice }),
    post(`${businessCart}/complete`, {}, { auth: alice }),
  ]);
  assert.equal(
    overlapping[0].order.id,
    overlapping[1].order.id,
    "Overlapping company confirmations preserve one order and schedule",
  );
  const bought = overlapping[0].order;
  const personalShape = { draft_order_id: bought.id };
  await assertUnpaidOrder(personalShape);
  assert.equal(
    (await post(`${businessCart}/complete`, {}, { auth: alice })).order.id,
    bought.id,
  );
  let businessState = (await request(proofPath(personalShape), { auth: alice }))
    .bank_transfer;
  assert.equal(businessState.accepted, false);
  await post(reviewPath(personalShape), { action: "approve" });
  businessState = (await request(proofPath(personalShape), { auth: alice }))
    .bank_transfer;
  assert.equal(businessState.accepted, true);
  assert.equal(businessState.preparation_allowed, true);
  await assertUnpaidOrder(personalShape);
  const cartSchedule = await request(schedulePath(personalShape), {
    auth: alice,
  });
  const cartTotal = Number(cartSchedule.totals.total);
  const cartPartial = Number((cartTotal / 2).toFixed(2));
  assert.equal(
    cents(
      (await recordReceipt(personalShape, cartPartial, "cart-partial")).totals
        .paid,
    ),
    cents(cartPartial),
  );
  assert.equal(
    cents(
      (
        await recordReceipt(
          personalShape,
          Number((cartTotal - cartPartial).toFixed(2)),
          "cart-balance",
        )
      ).totals.remaining,
    ),
    0,
  );
  await post(policyPath, { methods: businessMethods });

  // Disabled methods cannot be selected through a stale quote or a direct API call.
  await setSettings();
  const disabled = await createPublished();
  await setSettings({ enabled: false });
  await confirm(disabled, { status: [400, 403, 409, 422] });
  assert.equal((await nativeOrder(disabled)).is_draft_order, true);
  assert.ok(
    !(await getQuote(disabled)).payment_options.some(
      (m) => m.code === "bank_workflow",
    ),
  );
  await denied(settingsPath, { auth: alice });
  await denied(settingsPath, { auth: null });
  await denied(`${company(false, B)}/bank-transfer-settings`, { auth: bob });

  // No proof: acceptance on commitment, payment outstanding, release after receipt.
  await setSettings({ acceptance: "customer", release: "funds" });
  const immediate = await createPublished();
  const immediateResult = await confirm(immediate);
  assert.equal(quoteOf(immediateResult).status, "confirmed");
  await assertUnpaidOrder(immediate);
  const nativeBankSession = (await nativeOrder(immediate)).payment_collections
    .flatMap((c) => c.payment_sessions || [])
    .find((s) => s.provider_id === "pp_bank-transfer_bank");
  assert.equal(
    nativeBankSession?.data?.instructions,
    defaults.instructions,
    "Native provider consumes the merchant settings through signed server-side payment context",
  );
  const immediateState = await bankState(immediate);
  assert.equal(immediateState.accepted, true);
  assert.equal(immediateState.preparation_allowed, false);
  assert.equal(immediateState.proof, null);
  await assertPreparationBlocked(immediate);
  const repeated = await confirm(immediate);
  assert.equal(repeated.order.id, immediate.draft_order_id);
  assert.equal(
    repeated.payment_schedule.schedule.id,
    immediateResult.payment_schedule.schedule.id,
  );

  // Proof required: invalid or missing proof never converts the draft.
  await setSettings({
    proof_required: true,
    acceptance: "merchant",
    release: "accepted",
  });
  let reviewed = await createPublished();
  await confirm(reviewed, { status: [400, 403, 409, 422] });
  assert.equal((await nativeOrder(reviewed)).is_draft_order, true);
  await denied(proofPath(reviewed), {
    auth: null,
    method: "POST",
    body: { filename: "proof.pdf", content_base64: pdf.toString("base64") },
  });
  await denied(proofPath(reviewed), {
    auth: bob,
    method: "POST",
    body: { filename: "proof.pdf", content_base64: pdf.toString("base64") },
  });
  await invalid(proofPath(reviewed), {
    auth: alice,
    method: "POST",
    body: {
      filename: "proof.pdf",
      content_base64: Buffer.from("This is not a PDF").toString("base64"),
    },
  });
  await invalid(proofPath(reviewed), {
    auth: alice,
    method: "POST",
    body: { filename: "proof.pdf", content_base64: "not-valid-base64***" },
  });
  const limitFile = Buffer.alloc(5 * 1024 * 1024, 65);
  limitFile.write("%PDF-1.4");
  const largeProof = await upload(reviewed, {
    body: {
      filename: "preuve-limite.pdf",
      content_base64: limitFile.toString("base64"),
    },
  });
  assert.equal(largeProof.proof.size, limitFile.length);
  await invalid(proofPath(reviewed), {
    auth: alice,
    method: "POST",
    body: {
      filename: "trop-grand.pdf",
      content_base64: Buffer.concat([limitFile, Buffer.from("A")]).toString(
        "base64",
      ),
    },
  });
  const firstProof = (await upload(reviewed)).proof;
  assert.ok(firstProof.id);
  const listing = await request(proofPath(reviewed), { auth: alice });
  assert.ok(listing.proofs.some((p) => p.id === firstProof.id));
  assert.ok(!JSON.stringify(listing).includes("content_base64"));
  assert.ok(!JSON.stringify(listing).includes("data:application/pdf"));
  const download = `${proofPath(reviewed)}/${firstProof.id}/download`;
  assert.deepEqual(await request(download, { auth: alice, binary: true }), pdf);
  assert.deepEqual(
    await request(`${proofPath(reviewed, true)}/${firstProof.id}/download`, {
      binary: true,
    }),
    pdf,
  );
  await denied(download, { auth: null });
  await denied(download, { auth: bob });
  await denied(`${proofPath(reviewed, false, B)}/${firstProof.id}/download`, {
    auth: alice,
  });
  await confirm(reviewed);
  await assertUnpaidOrder(reviewed);
  let state = await bankState(reviewed);
  assert.equal(state.accepted, false);
  assert.equal(state.preparation_allowed, false);
  assert.equal(state.proof.id, firstProof.id);
  await assertPreparationBlocked(reviewed);
  await request(`${company(true)}/buyers/${buyer.id}`, {
    method: "DELETE",
    status: 204,
  });
  try {
    await denied(proofPath(reviewed), { auth: alice });
    await denied(`${proofPath(reviewed)}/${firstProof.id}/download`, {
      auth: alice,
    });
  } finally {
    await post(`/admin/regions/${fixture.region_id}`, {
      payment_providers: originalProviders,
    });
    await post(
      `${company(true)}/buyers`,
      { customer_id: buyer.id },
      { status: 201 },
    );
  }
  await denied(reviewPath(reviewed), {
    auth: alice,
    method: "POST",
    body: { action: "approve" },
  });
  await post(reviewPath(reviewed), {
    action: "reject",
    reason: "Le justificatif ne correspond pas au montant convenu.",
  });
  state = await bankState(reviewed);
  assert.equal(state.status, "rejected");
  assert.equal(state.accepted, false);
  assert.equal(
    (await nativeOrder(reviewed)).is_draft_order,
    false,
    "A rejected proof never turns a committed order back into a draft",
  );
  await assertPreparationBlocked(reviewed);
  const replacement = (await upload(reviewed)).proof;
  assert.notEqual(replacement.id, firstProof.id);
  assert.equal((await bankState(reviewed)).status, "pending");
  await post(reviewPath(reviewed), { action: "approve" });
  state = await bankState(reviewed);
  assert.equal(state.accepted, true);
  assert.equal(state.preparation_allowed, true);
  await assertUnpaidOrder(reviewed);
  await setSettings({
    enabled: false,
    proof_required: false,
    acceptance: "funds",
    release: "funds",
  });
  state = await bankState(reviewed);
  assert.equal(
    state.acceptance,
    "merchant",
    "Accepted orders retain the frozen bank agreement",
  );
  assert.equal(state.proof_required, true);
  assert.equal(state.preparation_allowed, true);
  await fulfillReleased(reviewed);

  // A proof belongs to the commercial version the customer reviewed.
  await setSettings({
    proof_required: true,
    acceptance: "customer",
    release: "accepted",
  });
  let changed = await createPublished();
  await upload(changed);
  changed = quoteOf(
    await post(quotePath(changed, true), {
      revision: changed.revision,
      items: [{ variant_id: fixture.variant_id, quantity: 2 }],
    }),
  );
  changed = await getQuote(
    quoteOf(
      await post(`${quotePath(changed, true)}/publish`, {
        revision: changed.revision,
      }),
    ),
  );
  await confirm(changed, { status: [400, 403, 409, 422] });
  assert.equal((await nativeOrder(changed)).is_draft_order, true);
  await upload(changed);
  await confirm(changed);
  assert.equal((await bankState(changed)).accepted, true);
  await assertUnpaidOrder(changed);

  // Funds condition: a merchant review cannot substitute for the actual receipt.
  await setSettings({
    proof_required: true,
    acceptance: "funds",
    release: "funds",
  });
  const funded = await createPublished();
  await upload(funded);
  await confirm(funded);
  await assertUnpaidOrder(funded);
  await post(reviewPath(funded), { action: "approve" });
  assert.equal((await bankState(funded)).accepted, false);
  await assertPreparationBlocked(funded);
  const total = Number(
    (await request(schedulePath(funded), { auth: alice })).totals.total,
  );
  const first = Math.floor(total * 50) / 100;
  let fundedSchedule = await recordReceipt(funded, first, "partial");
  assert.equal(cents(fundedSchedule.totals.paid), cents(first));
  assert.equal((await bankState(funded)).accepted, false);
  await assertPreparationBlocked(funded);
  fundedSchedule = await recordReceipt(
    funded,
    Number((total - first).toFixed(2)),
    "balance",
  );
  assert.equal(cents(fundedSchedule.totals.remaining), 0);
  state = await bankState(funded);
  assert.equal(state.accepted, true);
  assert.equal(state.preparation_allowed, true);
  assert.equal((await nativeOrder(funded)).is_draft_order, false);
  await fulfillReleased(funded);
  await setSettings({ acceptance: "customer", release: "accepted" });
  const strictMethods = (await request(policyPath)).company_methods.map((m) =>
    m.code === "bank_workflow"
      ? { ...m, terms: { ...m.terms, release: "paid" } }
      : m,
  );
  await post(policyPath, { methods: strictMethods });
  const strict = await createPublished();
  await confirm(strict);
  assert.equal((await bankState(strict)).accepted, true);
  assert.equal(
    (await bankState(strict)).preparation_allowed,
    false,
    "Explicit company paid terms remain stricter than shop bank defaults",
  );
  await assertUnpaidOrder(strict);
  await assertPreparationBlocked(strict);
  console.log(
    `Bank transfer: ${checks} HTTP checks passed; customer commitment, private proof, merchant review and actual funds remain distinct.`,
  );
} finally {
  await post(`/admin/regions/${fixture.region_id}`, {
    payment_providers: originalProviders,
  });
  await post(settingsPath, originalSettings);
  await post(quoteSettingsPath, originalQuoteSettings);
  await post(policyPath, { methods: originalPolicy.company_methods || [] });
}
