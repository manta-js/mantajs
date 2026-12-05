import assert from "node:assert/strict";
// Synthetic isolated company; restores the shop catalog. Run sequentially with all other suites.
const base = process.env.BACKEND_URL || "http://127.0.0.1:9101";
assert.match(base, /^http:\/\/(127\.0\.0\.1|localhost):\d+$/);
let key,
  merchant,
  alice,
  checks = 0;
async function api(path, body, auth = merchant, status = 200) {
  const r = await fetch(base + path, {
    method: body === undefined ? "GET" : "POST",
    headers: {
      "content-type": "application/json",
      ...(key ? { "x-publishable-api-key": key } : {}),
      ...(auth ? { authorization: `Bearer ${auth}` } : {}),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const data = await r.json().catch(() => null);
  assert.ok(
    [status].flat().includes(r.status),
    `${path}: ${r.status} ${JSON.stringify(data).slice(0, 700)}`,
  );
  checks++;
  return data;
}
const config = await api("/demo/config", undefined, null);
key = config.publishable_key;
merchant = (
  await api(
    "/auth/user/emailpass",
    { email: "demo-admin@example.test", password: "DemoAdmin!2026" },
    null,
  )
).token;
alice = (await api("/auth/customer/emailpass", config.alice, null)).token;
const bob = (
  await api(
    "/auth/customer/emailpass",
    { email: "bob@example.test", password: "BobDemo!2026" },
    null,
  )
).token;
await api("/admin/b2b/payment-catalog", undefined, null, [401, 403]);
await api("/admin/b2b/payment-catalog", undefined, alice, [401, 403]);
const original = await api("/admin/b2b/payment-catalog");
const cardProvider =
  original.providers.find((p) => p.id === "pp_demo-card_demo")?.id ??
  original.providers.find((p) => p.id.includes("demo-card"))?.id;
const bankProvider = original.providers.find(
  (p) => p.id === "pp_bank-transfer_bank",
)?.id;
assert.ok(
  cardProvider && bankProvider,
  "Register the demo card and the bundled pending bank-transfer provider",
);
const prefix = `policy_${Date.now().toString(36)}`;
const code = {
  card: `${prefix}_card`,
  bank: `${prefix}_bank`,
  net: `${prefix}_net30`,
};
const catalog = [
  {
    code: code.card,
    label: "Policy card",
    provider_id: cardProvider,
    kind: "immediate",
    default_enabled: true,
  },
  {
    code: code.bank,
    label: "Policy bank transfer",
    provider_id: bankProvider,
    kind: "deferred",
    default_enabled: false,
  },
  {
    code: code.net,
    label: "Policy invoice net 30",
    provider_id: bankProvider,
    kind: "deferred",
    default_enabled: false,
    terms: {
      confirmation: "commitment",
      release: "commitment",
      installments: [
        { code: "balance", share: 1, due: { event: "invoice", days: 30 } },
      ],
    },
  },
];
const f = config.proposition_demo;
let companyId;
let buyerId;
try {
  const company = (
    await api(
      "/admin/b2b/companies",
      {
        name: `Payment policy ${prefix}`,
        slug: prefix.replaceAll("_", "-"),
        currency_code: "eur",
      },
      merchant,
      201,
    )
  ).company;
  companyId = company.id;
  const { customer } = await api("/store/customers/me", undefined, alice);
  buyerId = customer.id;
  const admin = `/admin/b2b/companies/${companyId}`,
    store = `/store/b2b/companies/${companyId}`;
  await api(`${admin}/buyers`, { customer_id: customer.id }, merchant, 201);
  const address = {
    label: "Policy Paris",
    first_name: "Alice",
    last_name: "Demo",
    company: company.name,
    address_1: "12 rue des Ateliers",
    city: "Paris",
    postal_code: "75002",
    country_code: "fr",
  };
  const shipping = (
    await api(
      `${admin}/addresses`,
      { ...address, kind: "shipping" },
      merchant,
      201,
    )
  ).address;
  await api(
    `${admin}/addresses`,
    { ...address, kind: "billing" },
    merchant,
    201,
  );
  await api("/admin/b2b/payment-catalog", {
    methods: [...original.catalog.methods, ...catalog],
  });
  const ownCodes = (p) =>
    p.payment_options
      .map((m) => m.code)
      .filter((c) => Object.values(code).includes(c));
  assert.deepEqual(
    ownCodes(await api(`${store}/payment-options`, undefined, alice)),
    [code.card],
  );
  await api(`${admin}/payment-overrides`, {
    overrides: [
      { code: code.card, enabled: false },
      { code: code.net, enabled: true },
    ],
  });
  assert.deepEqual(
    ownCodes(await api(`${store}/payment-options`, undefined, alice)),
    [code.net],
  );
  const draft = async () =>
    (
      await api(
        `${admin}/propositions`,
        {
          customer_id: customer.id,
          email: "synthetic-bank-checkout@example.test",
          shipping_phone: "+33100000000",
          region_id: f.region_id,
          sales_channel_id: f.sales_channel_id,
          shipping_address_id: shipping.id,
          items: [{ variant_id: f.variant_id, quantity: 1 }],
          shipping_option_id: f.weight_shipping_option_id,
        },
        merchant,
        201,
      )
    ).proposition;
  const p = await draft(),
    next = await draft();
  const override = `${admin}/orders/${p.draft_order_id}/payment-overrides`;
  await api(override, {
    overrides: [
      { code: code.bank, enabled: true },
      { code: code.net, enabled: false },
    ],
  });
  const scoped = await api(
    `${store}/payment-options?resource_id=${p.draft_order_id}`,
    undefined,
    alice,
  );
  assert.deepEqual(ownCodes(scoped), [code.bank]);
  assert.equal(scoped.provenance.options[code.bank], "resource");
  assert.deepEqual(
    ownCodes(
      await api(
        `${store}/payment-options?resource_id=${next.draft_order_id}`,
        undefined,
        alice,
      ),
    ),
    [code.net],
  );
  await api(
    `/admin/b2b/companies/${config.company_ids.A}/orders/${p.draft_order_id}/payment-overrides`,
    { overrides: [{ code: code.bank, enabled: true }] },
    merchant,
    [400, 403, 404],
  );
  await api(
    `${store}/payment-options?resource_id=${p.draft_order_id}`,
    undefined,
    bob,
    [401, 403, 404],
  );
  await api(
    `${store}/payment-options?resource_id=${p.draft_order_id}`,
    undefined,
    null,
    [401, 403],
  );
  await api(
    override,
    { overrides: [{ code: "missing", enabled: true }] },
    merchant,
    [400, 422],
  );
  const publish = async (q) =>
    (
      await api(`${admin}/propositions/${q.id}/publish`, {
        revision: q.revision,
      })
    ).proposition;
  const review = async (q) =>
    (await api(`${store}/propositions/${q.id}`, undefined, alice)).proposition;
  const confirm = async (q, paymentCode, status = 200) =>
    api(
      `${store}/propositions/${q.id}/confirm`,
      {
        revision: q.revision,
        payment_code: paymentCode,
        payment_policy_version: q.payment_policy_version,
        payment_data: { outcome: "approved" },
      },
      alice,
      status,
    );
  await publish(p);
  const reviewed = await review(p);
  assert.ok(
    reviewed.payment_options.some((m) => m.code === code.bank),
    "Quote uses resource-scoped effective options",
  );
  const accepted = await confirm(reviewed, code.bank);
  assert.equal(accepted.order.id, p.draft_order_id);
  const schedule = `${admin}/orders/${accepted.order.id}/payment-schedule`;
  let view = await api(schedule);
  assert.equal(view.schedule.snapshot.resource_id, p.draft_order_id);
  assert.equal(
    view.schedule.snapshot.policy_provenance.resource_id,
    p.draft_order_id,
  );
  assert.equal(
    view.schedule.snapshot.policy_provenance.options[code.bank],
    "resource",
  );
  assert.match(view.schedule.snapshot.policy_token, /^[a-f0-9]{64}$/);
  assert.equal(view.totals.paid, 0, "Bank session is not a capture");
  assert.ok(view.requests.some((r) => r.status === "pending"));
  await api(override, { overrides: [] }, merchant, [400, 403, 409]);
  const amount = Number((view.totals.total / 3).toFixed(2));
  const receipt = {
    amount,
    reference: `Synthetic receipt ${prefix}`,
    idempotency_key: `${prefix}_receipt`,
  };
  const receiptPath = `${schedule}/installments/${view.installments[0].id}/record-payment`;
  view = await api(receiptPath, receipt);
  assert.equal(view.totals.paid, amount);
  const repeated = await api(receiptPath, receipt);
  assert.equal(
    repeated.totals.paid,
    amount,
    "Receipt replay must not create another capture",
  );
  assert.equal(
    Number((repeated.totals.paid + repeated.totals.remaining).toFixed(2)),
    Number(repeated.totals.total.toFixed(2)),
  );
  await api(
    `${store}/orders/${accepted.order.id}/payment-schedule/installments/${view.installments[0].id}/record-payment`,
    receipt,
    alice,
    [400, 401, 403, 404],
  );
  await publish(next);
  const stale = await review(next);
  await api(`${admin}/orders/${next.draft_order_id}/payment-overrides`, {
    overrides: [{ code: code.card, enabled: true }],
  });
  await confirm(stale, code.net, [400, 403, 409, 422]);
  const fresh = await review(next);
  const netOrder = await confirm(fresh, code.net);
  const netSchedule = `${admin}/orders/${netOrder.order.id}/payment-schedule`;
  let net = await api(netSchedule);
  assert.equal(
    net.requests.length,
    0,
    "Invoice net terms create no premature payment collection",
  );
  await api(`${netSchedule}/events`, {
    event: "invoice",
    at: new Date(Date.now() - 30 * 86400000 - 60000).toISOString(),
    idempotency_key: `${prefix}_invoice`,
  });
  net = await api(netSchedule);
  assert.equal(
    net.installments[0].status,
    "overdue",
    "A debt overdue by one minute must be visible without a hidden day of grace",
  );
  await api("/admin/b2b/payment-catalog", {
    methods: catalog.filter((method) => method.code !== code.bank),
  });
  const historical = await api(`${admin}/propositions/${p.id}`);
  assert.equal(historical.proposition.status, "confirmed");
  assert.equal(
    historical.proposition.payment_schedule.schedule.snapshot.method.code,
    code.bank,
  );
  assert.ok(
    !historical.proposition.payment_options.some(
      (method) => method.code === code.bank,
    ),
  );
  console.log(
    JSON.stringify({
      checks,
      company_id: companyId,
      bank_order: accepted.order.id,
      net_order: netOrder.order.id,
      scope:
        "native effective-policy, isolated quote exception, pending bank and partial receipt",
    }),
  );
} finally {
  if (companyId && buyerId) {
    const revoked = await fetch(
      `${base}/admin/b2b/companies/${companyId}/buyers/${buyerId}`,
      {
        method: "DELETE",
        headers: { authorization: `Bearer ${merchant}` },
      },
    );
    assert.equal(revoked.status, 204);
  }
  await api("/admin/b2b/payment-catalog", {
    methods: original.catalog.methods,
  });
}
