import assert from "node:assert/strict";

// Run sequentially against the synthetic demo; other suites must not change A's policy/access.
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
const post = (path, body = {}, overrides = {}) =>
  request(path, { method: "POST", body, ...overrides });
const deny = (path, overrides = {}) =>
  request(path, { ...overrides, status: [401, 403, 404] });
const invalid = (path, overrides = {}) =>
  request(path, { ...overrides, status: [400, 402, 403, 409, 422] });
const cents = (value) => Math.round(Number(value) * 100);
const money = (actual, expected, label) =>
  assert.equal(cents(actual), cents(expected), label);
const sum = (rows, field) =>
  rows.reduce((total, row) => total + cents(row[field]), 0) / 100;
const config = await request("/demo/config", { auth: null });
const fixture = config.proposition_demo;
assert.ok(
  fixture?.weight_shipping_option_id && fixture.payment_templates,
  "Seed weight shipping and commercial payment schedules before running acceptance",
);
key = config.publishable_key;
merchant = (
  await post(
    "/auth/user/emailpass",
    {
      email: "demo-admin@example.test",
      password: "DemoAdmin!2026",
    },
    { auth: null },
  )
).token;
alice = (await post("/auth/customer/emailpass", config.alice, { auth: null }))
  .token;
const bob = (
  await post(
    "/auth/customer/emailpass",
    {
      email: "bob@example.test",
      password: "BobDemo!2026",
    },
    { auth: null },
  )
).token;
const { customer } = await request("/store/customers/me", { auth: alice });
const { A, B } = config.company_ids;
const company = (id = A, admin = false) =>
  `/${admin ? "admin" : "store"}/b2b/companies/${id}`;
const policies = (id = A) => `${company(id, true)}/payment-options`;
const proposalPath = (p, admin = false, id = p.company_id) =>
  `${company(id, admin)}/propositions/${p.id}`;
const schedulePath = (orderId, admin = false, id = A) =>
  `${company(id, admin)}/orders/${orderId}/payment-schedule`;
const restoreBuyer = () =>
  post(
    `${company(A, true)}/buyers`,
    { customer_id: customer.id },
    { status: 201 },
  );
await restoreBuyer();
const original = await request(policies());
const getProposal = async (p) =>
  (await request(proposalPath(p), { auth: alice })).proposition;
const getSchedule = (id, admin = false) =>
  request(schedulePath(id, admin), { auth: admin ? merchant : alice });
const reconcile = (id) => post(`${schedulePath(id, true)}/reconcile`);
const nativeOrder = async (id) => {
  const fields = encodeURIComponent(
    "+is_draft_order,+payment_status,*items,*payment_collections,*payment_collections.payments,*payment_collections.payments.captures,*payment_collections.payments.refunds,*payment_collections.payment_sessions",
  );
  const native = await request(`/admin/b2b/orders/${id}?fields=${fields}`, {
    status: [200, 404],
  });
  if (native.order) return native.order;
  const draft = await request(`/admin/b2b/draft-orders/${id}?fields=${fields}`);
  assert.ok(
    draft.draft_order,
    "Company Draft must be fetched from its dedicated B2B endpoint",
  );
  return draft.draft_order;
};
const payments = (order) =>
  (order.payment_collections || []).flatMap((c) => c.payments || []);
const nativeNet = (order) =>
  payments(order).reduce(
    (total, p) =>
      total + sum(p.captures || [], "amount") - sum(p.refunds || [], "amount"),
    0,
  );
function balanced(view) {
  money(
    sum(view.installments, "amount"),
    view.totals.total,
    "Installments sum to current native total",
  );
  money(
    sum(view.installments, "paid"),
    view.totals.paid,
    "Paid allocations sum exactly once",
  );
  money(
    Number(view.totals.paid) + Number(view.totals.remaining),
    view.totals.total,
    "Paid plus debt equals native total",
  );
  for (const installment of view.installments)
    money(
      installment.paid + installment.remaining,
      installment.amount,
      "Installment allocation balances",
    );
}
async function create({ id = A, quantity = 4, ...overrides } = {}) {
  return (
    await post(
      `${company(id, true)}/propositions`,
      {
        customer_id: customer.id,
        email: "synthetic-bank-checkout@example.test",
        shipping_phone: "+33100000000",
        region_id: fixture.region_id,
        sales_channel_id: fixture.sales_channel_id,
        shipping_address_id: fixture.addresses[id === A ? "A" : "B"].fr,
        items: [{ variant_id: fixture.variant_id, quantity }],
        shipping_option_id: fixture.weight_shipping_option_id,
        ...overrides,
      },
      { status: 201 },
    )
  ).proposition;
}
const publish = async (p) =>
  (await post(`${proposalPath(p, true)}/publish`, { revision: p.revision }))
    .proposition;
const confirm = (p, code, outcome = "approved", overrides = {}) =>
  post(
    `${proposalPath(p)}/confirm`,
    {
      revision: p.revision,
      payment_code: code,
      payment_policy_version: p.payment_policy_version,
      payment_data: { outcome },
    },
    { auth: alice, ...overrides },
  );
async function accepted(code, overrides = {}) {
  const p = await getProposal(await publish(await create(overrides)));
  const result = await confirm(p, code);
  assert.equal(result.proposition.status, "confirmed");
  assert.equal(result.order.id, p.draft_order_id);
  const view = await reconcile(result.order.id);
  balanced(view);
  money(
    view.totals.total,
    p.draft_order.total,
    "Schedule uses final native TTC",
  );
  money(
    view.totals.paid,
    0,
    "Authorization/commitment never fabricates capture",
  );
  assert.equal((await nativeOrder(result.order.id)).is_draft_order, false);
  assert.equal(
    (await getProposal(p)).payment_schedule.schedule.id,
    view.schedule.id,
  );
  return { p, id: result.order.id, view };
}
async function captureInitial(id, view) {
  const order = await nativeOrder(id);
  const requestCollections = new Set(
    view.requests.map((r) => r.payment_collection_id),
  );
  const initial = (order.payment_collections || [])
    .filter((c) => requestCollections.has(c.id))
    .flatMap((c) => c.payments || []);
  assert.ok(
    initial.length,
    "Initial authorization is backed by native Payment records",
  );
  for (const payment of initial)
    await post(`/admin/b2b/payments/${payment.id}/capture`);
  const expectedCaptured = nativeNet(await nativeOrder(id));
  let persisted;
  for (let attempt = 0; attempt < 30; attempt++) {
    persisted = await getSchedule(id);
    if (cents(persisted.totals.paid) === cents(expectedCaptured)) break;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  money(
    persisted.totals.paid,
    expectedCaptured,
    "Native capture subscriber persists allocations before manual reconciliation",
  );
  const captured = await reconcile(id);
  balanced(captured);
  money(
    captured.totals.paid,
    nativeNet(await nativeOrder(id)),
    "Native captures equal schedule allocations",
  );
  return { view: captured, payment: initial[0] };
}
const keyFor = (label) => `acceptance:${label}`;
async function event(id, name, daysAgo = 32) {
  const at = new Date(Date.now() - daysAgo * 86400000).toISOString();
  const body = { event: name, at, idempotency_key: keyFor(name) };
  const view = await post(`${schedulePath(id, true)}/events`, body);
  const repeated = await post(`${schedulePath(id, true)}/events`, body);
  assert.deepEqual(
    repeated.installments.map((i) => i.due_at),
    view.installments.map((i) => i.due_at),
  );
  await invalid(`${schedulePath(id, true)}/events`, {
    method: "POST",
    body: { ...body, at: new Date(Date.parse(at) + 1000).toISOString() },
  });
  return view;
}
async function receipt(id, installment, amount, label) {
  const path = `${schedulePath(id, true)}/installments/${installment.id}/record-payment`;
  const body = {
    amount,
    idempotency_key: keyFor(label),
    reference: `Synthetic received bank funds ${label}`,
  };
  const view = await post(path, body);
  const repeated = await post(path, body);
  money(
    repeated.totals.paid,
    view.totals.paid,
    "Duplicate bank receipt does not recapture",
  );
  assert.equal(repeated.requests.length, view.requests.length);
  await invalid(path, {
    method: "POST",
    body: { ...body, amount: amount + 1 },
  });
  balanced(view);
  money(
    view.totals.paid,
    nativeNet(await nativeOrder(id)),
    "Bank receipt uses actual native capture",
  );
  return view;
}
try {
  const codes = original.payment_options.map((o) => o.code);
  for (const code of [
    "card",
    "bank_transfer",
    "card_2x",
    "card_3x",
    "deposit_30",
    "mixed_30",
    "net_30",
    "custom_4x",
  ])
    assert.ok(codes.includes(code), `Missing A option ${code}`);
  assert.deepEqual(
    (
      await request(`${company(B)}/payment-options`, { auth: alice })
    ).payment_options.map((o) => o.code),
    ["card"],
  );
  await deny(policies(), { auth: alice });

  const p = await getProposal(await publish(await create()));
  money(p.draft_order.items[0].quantity, 4, "Four server-weighted 1kg bags");
  money(p.draft_order.items[0].unit_price, 80, "Company A native price");
  money(p.draft_order.shipping_subtotal, 18, "France 4kg native shipping band");
  money(
    p.draft_order.tax_total,
    67.6,
    "Native French 20% item and shipping tax",
  );
  money(p.draft_order.total, 405.6, "Final native TTC");
  const preview = p.payment_options.find(
    (o) => o.code === "card_2x",
  ).schedule_preview;
  money(preview.total, p.draft_order.total, "Preview is based on native TTC");
  money(
    preview.amount_due_now,
    Number(p.draft_order.total) / 2,
    "Only first half due now",
  );
  assert.equal(preview.installments.length, 2);
  money(
    sum(preview.installments, "amount"),
    p.draft_order.total,
    "Preview rounding preserves TTC",
  );
  await confirm(p, "card_2x", "declined", { status: [400, 402, 409, 422] });
  assert.equal((await getProposal(p)).status, "published");
  assert.equal((await nativeOrder(p.draft_order_id)).is_draft_order, true);
  const confirmed = await confirm(p, "card_2x");
  const id = confirmed.order.id;
  let view = await reconcile(id);
  balanced(view);
  money(view.totals.paid, 0, "Initial card is authorized, not captured");
  money(
    view.totals.authorized,
    preview.amount_due_now,
    "Only first installment authorized",
  );
  money(
    view.totals.reserved,
    preview.amount_due_now,
    "Only first installment reserved",
  );
  const again = await confirm(p, "card_2x");
  assert.equal(
    again.order.id,
    id,
    "Confirmation retry returns same native order",
  );
  const fulfillmentDenied = await invalid(
    `/admin/b2b/orders/${id}/fulfillments`,
    {
      method: "POST",
      body: {},
    },
  );
  assert.match(fulfillmentDenied.message, /require settled funds/);
  for (const route of [
    "Fulfillments",
    "%66ulfillments",
    "fulfillments/not-a-fulfillment/Shipments",
  ]) {
    const denied = await invalid(`/admin/b2b/orders/${id}/${route}`, {
      method: "POST",
      body: {},
    });
    assert.match(denied.message, /require settled funds/);
  }
  const captured = await captureInitial(id, view);
  view = captured.view;
  money(
    view.totals.paid,
    preview.amount_due_now,
    "Only first installment captured",
  );
  // Native duplicate capture may return its existing result or reject; either must preserve ledger.
  await post(
    `/admin/b2b/payments/${captured.payment.id}/capture`,
    {},
    { status: [200, 400, 409, 422] },
  );
  view = await reconcile(id);
  money(
    view.totals.paid,
    preview.amount_due_now,
    "Duplicate native capture cannot double allocate",
  );
  assert.equal(view.installments[0].status, "paid");
  const capturedRequest = view.requests.find((r) => r.status === "paid");
  assert.ok(capturedRequest);
  await invalid(
    `${schedulePath(id, true)}/requests/${capturedRequest.id}/cancel`,
    { method: "POST", body: {} },
  );
  money(
    (await getSchedule(id)).totals.paid,
    preview.amount_due_now,
    "Voiding a captured request cannot erase funds",
  );
  assert.equal(view.installments[1].status, "planned");
  await invalid(
    `${schedulePath(id)}/installments/${view.installments[1].id}/payment-requests`,
    {
      method: "POST",
      auth: alice,
      body: { idempotency_key: keyFor("premature") },
    },
  );

  const three = await accepted("card_3x", {
    quantity: 1,
    items: [{ variant_id: fixture.variant_id, quantity: 1, unit_price: 80.01 }],
  });
  assert.equal(three.view.installments.length, 3);
  const t = cents(three.view.totals.total),
    part = Math.floor(t / 3);
  assert.deepEqual(
    three.view.installments.map((i) => cents(i.amount)),
    [part, part, t - part * 2],
  );
  money(
    three.view.totals.authorized,
    part / 100,
    "3x only authorizes first rounded part",
  );
  const four = await accepted("custom_4x");
  assert.equal(four.view.installments.length, 4);
  assert.deepEqual(
    four.view.installments.map((i) => cents(i.amount)),
    [8112, 12168, 12168, 8112],
  );
  const anchor = Date.parse(four.view.installments[0].due_at);
  assert.deepEqual(
    four.view.installments.map((i) =>
      Math.round((Date.parse(i.due_at) - anchor) / 86400000),
    ),
    [0, 15, 30, 60],
  );
  const tooLarge = await getProposal(
    await publish(
      await create({
        quantity: 4,
        items: [
          { variant_id: fixture.variant_id, quantity: 4, unit_price: 300 },
        ],
      }),
    ),
  );
  assert.ok(Number(tooLarge.draft_order.total) > 1000);
  assert.ok(!tooLarge.payment_options.some((o) => o.code === "card_2x"));
  await confirm(tooLarge, "card_2x", "approved", {
    status: [400, 403, 409, 422],
  });
  assert.equal(
    (await nativeOrder(tooLarge.draft_order_id)).is_draft_order,
    true,
  );

  const bank = await accepted("bank_transfer", { quantity: 6 });
  money(bank.view.totals.total, 606, "6kg France native total");
  const bankNative = await nativeOrder(bank.id);
  assert.ok(
    bankNative.payment_collections
      .flatMap((c) => c.payment_sessions || [])
      .some((s) => s.status === "pending_authorization"),
  );
  let bankView = await receipt(
    bank.id,
    bank.view.installments[0],
    200,
    "bank200",
  );
  money(bankView.totals.paid, 200, "First bank receipt allocates exactly 200");
  money(
    bankView.totals.remaining,
    406,
    "Partial bank receipt leaves exact debt",
  );
  assert.equal(bankView.installments[0].status, "overdue");
  assert.ok(
    new Date(bankView.installments[0].due_at).getTime() < Date.now(),
    "An unpaid balance already due remains overdue after a partial receipt",
  );
  await deny(
    `${schedulePath(bank.id)}/installments/${bankView.installments[0].id}/record-payment`,
    {
      method: "POST",
      auth: alice,
      body: {
        amount: 406,
        idempotency_key: keyFor("forged-receipt"),
        reference: "Buyer cannot attest receipt",
      },
    },
  );
  bankView = await receipt(bank.id, bankView.installments[0], 406, "bank-rest");
  money(bankView.totals.remaining, 0, "Remaining bank receipt settles debt");
  assert.equal(bankView.installments[0].status, "paid");

  const canceledOrder = await accepted("bank_transfer");
  const initialBankRequest = canceledOrder.view.requests[0];
  let canceledView = await post(
    `${schedulePath(canceledOrder.id, true)}/requests/${initialBankRequest.id}/cancel`,
  );
  assert.equal(
    canceledView.requests.find((r) => r.id === initialBankRequest.id).status,
    "canceled",
  );
  money(
    canceledView.totals.paid,
    0,
    "Voiding pending bank funds does not fabricate payment",
  );
  money(
    canceledView.totals.remaining,
    canceledOrder.view.totals.total,
    "Voiding request preserves active order debt",
  );
  const recreatedBank = await post(
    `${schedulePath(canceledOrder.id)}/installments/${canceledView.installments[0].id}/payment-requests`,
    { idempotency_key: keyFor("bank-after-cancel") },
    { auth: alice },
  );
  assert.notEqual(
    recreatedBank.request.id,
    initialBankRequest.id,
    "Cancellation permits a fresh payment request",
  );
  assert.notEqual(
    recreatedBank.collection.id,
    initialBankRequest.payment_collection_id,
  );
  await post(`/admin/b2b/orders/${canceledOrder.id}/cancel`);
  canceledView = await post(`${schedulePath(canceledOrder.id, true)}/cancel`);
  assert.equal(canceledView.schedule.status, "canceled");
  assert.ok(canceledView.installments.every((i) => i.status === "canceled"));
  money(
    canceledView.totals.remaining,
    0,
    "Canceled order has no collectible balance",
  );
  money(
    nativeNet(await nativeOrder(canceledOrder.id)),
    0,
    "Canceled bank order has no fake capture",
  );
  await invalid(
    `${schedulePath(canceledOrder.id)}/installments/${canceledView.installments[0].id}/payment-requests`,
    {
      method: "POST",
      auth: alice,
      body: { idempotency_key: keyFor("canceled-order-request") },
    },
  );
  const net = await accepted("net_30");
  assert.equal(
    net.view.requests.length,
    0,
    "Net30 creates no initial payment request",
  );
  assert.equal(
    (await nativeOrder(net.id)).payment_collections.flatMap(
      (c) => c.payment_sessions || [],
    ).length,
    0,
    "Net30 has no fictitious initial session",
  );
  assert.equal(net.view.installments[0].due_at, null);
  assert.equal(net.view.installments[0].status, "planned");
  const netDue = await event(net.id, "invoice", 32);
  assert.equal(netDue.installments[0].status, "overdue");
  assert.ok(Date.parse(netDue.installments[0].due_at) < Date.now() - 86400000);
  const mixed = await accepted("mixed_30");
  assert.notEqual(
    mixed.view.installments[0].provider_id,
    mixed.view.installments[1].provider_id,
  );
  money(
    mixed.view.totals.authorized,
    121.68,
    "Mixed terms authorize only 30% card deposit",
  );
  const mixedCaptured = await captureInitial(mixed.id, mixed.view);
  let mixedDue = await event(mixed.id, "invoice");
  assert.equal(mixedDue.installments[1].status, "overdue");
  mixedDue = await receipt(
    mixed.id,
    mixedDue.installments[1],
    mixedDue.installments[1].remaining,
    "mixed-bank",
  );
  money(
    mixedDue.totals.remaining,
    0,
    "Card deposit plus bank balance settles mixed schedule",
  );
  money(
    mixedCaptured.view.totals.paid,
    121.68,
    "Card deposit captured exactly once",
  );

  const deposit = await accepted("deposit_30");
  let depositView = (await captureInitial(deposit.id, deposit.view)).view;
  money(depositView.totals.paid, 121.68, "30% deposit native capture");
  // Native order edit after a deposit changes debt while preserving accepted terms and captures.
  const beforeEdit = await nativeOrder(deposit.id);
  const snapshot = JSON.stringify(depositView.schedule.snapshot);
  await post("/admin/b2b/order-edits", {
    order_id: deposit.id,
    description: "Synthetic quantity increase after deposit",
  });
  await post(
    `/admin/b2b/order-edits/${deposit.id}/items/item/${beforeEdit.items[0].id}`,
    { quantity: 5 },
  );
  await post(`/admin/b2b/order-edits/${deposit.id}/request`, {
    no_notification: true,
  });
  await post(`/admin/b2b/order-edits/${deposit.id}/confirm`);
  const afterEdit = await nativeOrder(deposit.id);
  assert.ok(
    Number(afterEdit.total) > Number(beforeEdit.total),
    "Native confirmed quantity edit increases total",
  );
  depositView = await reconcile(deposit.id);
  balanced(depositView);
  money(
    depositView.totals.total,
    afterEdit.total,
    "Reconciliation uses edited native total",
  );
  money(
    depositView.totals.paid,
    121.68,
    "Order edit preserves actual deposit capture",
  );
  assert.equal(
    JSON.stringify(depositView.schedule.snapshot),
    snapshot,
    "Accepted commercial snapshot stays immutable",
  );
  money(
    depositView.installments[0].amount,
    121.68,
    "Order edit preserves deposit amount",
  );
  depositView = await event(deposit.id, "shipment", 2);
  assert.equal(depositView.installments[1].status, "overdue");
  const installment = depositView.installments[1];
  const paymentPath = `${schedulePath(deposit.id)}/installments/${installment.id}/payment-requests`;
  const paymentBody = {
    amount: installment.remaining,
    idempotency_key: keyFor("balance-card"),
    data: { outcome: "declined" },
  };
  const failed = await post(paymentPath, paymentBody, { auth: alice });
  const authorize = `${schedulePath(deposit.id)}/requests/${failed.request.id}/authorize`;
  await post(authorize, {}, { auth: alice, status: [200, 400, 402, 409, 422] });
  depositView = await reconcile(deposit.id);
  money(
    depositView.totals.paid,
    121.68,
    "Later decline leaves captured deposit and order intact",
  );
  assert.equal((await nativeOrder(deposit.id)).is_draft_order, false);
  assert.ok(depositView.installments[1].remaining > 0);
  const retry = await post(
    paymentPath,
    { ...paymentBody, data: { outcome: "approved" } },
    { auth: alice },
  );
  assert.equal(
    retry.request.id,
    failed.request.id,
    "Retry resumes the same request",
  );
  await invalid(paymentPath, {
    method: "POST",
    auth: alice,
    body: { ...paymentBody, amount: installment.remaining - 1 },
  });
  const paid = await post(authorize, {}, { auth: alice });
  balanced(paid);
  money(
    paid.totals.remaining,
    0,
    "Approved balance retry settles original order",
  );
  money(
    paid.totals.paid,
    nativeNet(await nativeOrder(deposit.id)),
    "All schedule paid equals actual native captures",
  );
  await post(authorize, {}, { auth: alice });
  money(
    (await reconcile(deposit.id)).totals.paid,
    paid.totals.paid,
    "Authorize retry does not duplicate capture",
  );

  const refundPayment = payments(await nativeOrder(deposit.id)).find(
    (p) => sum(p.captures || [], "amount") >= 10,
  );
  assert.ok(refundPayment);
  const refunded = await post(`${schedulePath(deposit.id, true)}/refund`, {
    payment_id: refundPayment.id,
    amount: 10,
    idempotency_key: keyFor("refund10"),
  });
  const nativeRefunded = await nativeOrder(deposit.id);
  const creditedQuote = (await request(proposalPath(deposit.p, true)))
    .proposition.draft_order;
  money(
    creditedQuote.credit_line_total,
    10,
    "Native refund credit is retained in the quote's financial projection",
  );
  money(
    creditedQuote.original_total -
      creditedQuote.discount_total -
      creditedQuote.credit_line_total,
    creditedQuote.total,
    "Displayed gross amounts, discounts and credits reconcile to the native total",
  );
  money(
    sum(
      payments(nativeRefunded).flatMap((p) => p.refunds || []),
      "amount",
    ),
    10,
    "Refund is an actual native financial movement",
  );
  money(
    refunded.totals.paid,
    nativeNet(nativeRefunded),
    "Refund net capture is reconciled",
  );
  money(
    refunded.totals.total,
    nativeRefunded.total,
    "Refund uses native order adjustment",
  );
  money(
    refunded.totals.remaining,
    0,
    "Native refund credit must not arbitrarily reopen settled debt",
  );
  balanced(refunded);
  const refundedAgain = await post(`${schedulePath(deposit.id, true)}/refund`, {
    payment_id: refundPayment.id,
    amount: 10,
    idempotency_key: keyFor("refund10"),
  });
  money(
    refundedAgain.totals.paid,
    refunded.totals.paid,
    "Refund key deduplicates native movement",
  );

  // Current company policy and membership are checked at every schedule action.
  const restricted = await getProposal(await publish(await create()));
  await post(policies(), {
    methods: original.payment_options.filter((o) => o.code !== "card_2x"),
  });
  await confirm(restricted, "card_2x", "approved", {
    status: [400, 403, 409, 422],
  });
  assert.equal(
    (await nativeOrder(restricted.draft_order_id)).is_draft_order,
    true,
  );
  money(
    (await getSchedule(id)).totals.paid,
    preview.amount_due_now,
    "Disabling option preserves accepted schedule",
  );
  await post(policies(), { methods: original.payment_options });
  const b = await getProposal(await publish(await create({ id: B })));
  await confirm(b, "card_2x", "approved", { status: [400, 403, 409, 422] });
  await deny(schedulePath(id, false, B), { auth: alice });
  await deny(schedulePath(id), { auth: bob });
  await deny(schedulePath(id, true), { auth: alice });
  await deny(`/store/orders/${id}`, { auth: alice });
  assert.equal(
    (await request(`/store/orders?id=${id}`, { auth: alice })).orders.length,
    0,
  );
  const pc = (await nativeOrder(id)).payment_collections.find(
    (c) => c.payments?.length,
  );
  await deny(`/store/payment-collections/${pc.id}/payment-sessions`, {
    method: "POST",
    auth: alice,
    body: { provider_id: original.payment_options[0].provider_id },
  });
  await deny(`/store/orders/${id.replace(/^o/, "%6f")}`, { auth: alice });
  await request(`${company(A, true)}/buyers/${customer.id}`, {
    method: "DELETE",
    status: 204,
  });
  await deny(schedulePath(id), { auth: alice });
  await deny(
    `${schedulePath(deposit.id)}/requests/${failed.request.id}/authorize`,
    { method: "POST", auth: alice, body: {} },
  );
  await deny(proposalPath(restricted), { auth: alice });
  await deny(`${proposalPath(restricted)}/confirm`, {
    method: "POST",
    auth: alice,
    body: {
      revision: restricted.revision,
      payment_code: "card",
      payment_policy_version: restricted.payment_policy_version,
    },
  });
  assert.ok(
    (await request(`${company(B)}/payment-options`, { auth: alice }))
      .payment_options.length,
  );
  money(
    (await getSchedule(id, true)).totals.paid,
    preview.amount_due_now,
    "Buyer revocation preserves company debt and merchant access",
  );
  console.log(
    `PASS ${checks} real HTTP responses: native weighted shipping/TTC, 2x/3x/4x, deposits, net30/mixed terms, authorization versus capture, partial bank receipts, due events, decline/retry, native edits/refund, idempotency, policy and company isolation/revocation.`,
  );
} finally {
  await post(policies(), { methods: original.payment_options });
  await restoreBuyer();
}
