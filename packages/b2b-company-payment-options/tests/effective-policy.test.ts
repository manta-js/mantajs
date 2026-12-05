import { test } from "node:test";
import assert from "node:assert/strict";
import {
  resolveEffectivePaymentOptions,
  paymentProviderData,
  installmentStatus,
} from "../src/lib/effective-policy.ts";
const card = {
  code: "card",
  label: "Card",
  provider_id: "pp_stripe",
  kind: "immediate",
} as const;
const net = {
  code: "net30",
  label: "Net 30",
  provider_id: "pp_bank",
  kind: "deferred",
} as const;
const catalog = [
  { ...card, default_enabled: true },
  { ...net, default_enabled: false },
];
test("shop defaults, company denial, quote exception and next-quote isolation", () => {
  assert.deepEqual(
    resolveEffectivePaymentOptions(
      catalog,
      [],
      [],
      [],
      ["pp_stripe", "pp_bank"],
    ).options.map((x) => x.code),
    ["card"],
  );
  const company = [
    { code: "card", enabled: false },
    { code: "net30", enabled: true },
  ];
  assert.deepEqual(
    resolveEffectivePaymentOptions(
      catalog,
      [],
      company,
      [],
      ["pp_stripe", "pp_bank"],
    ).options.map((x) => x.code),
    ["net30"],
  );
  const exceptional = resolveEffectivePaymentOptions(
    catalog,
    [],
    company,
    [
      { code: "card", enabled: true },
      { code: "net30", enabled: false },
    ],
    ["pp_stripe", "pp_bank"],
  );
  assert.deepEqual(
    exceptional.options.map((x) => x.code),
    ["card"],
  );
  assert.equal(exceptional.provenance.card, "resource");
  assert.deepEqual(
    resolveEffectivePaymentOptions(
      catalog,
      [],
      company,
      [],
      ["pp_stripe", "pp_bank"],
    ).options.map((x) => x.code),
    ["net30"],
  );
});
test("native disabled providers override all commercial grants, including installment providers", () => {
  assert.deepEqual(
    resolveEffectivePaymentOptions(
      catalog,
      [],
      [],
      [{ code: "net30", enabled: true }],
      ["pp_stripe"],
    ).options.map((x) => x.code),
    ["card"],
  );
  const mixed = {
    ...card,
    terms: {
      confirmation: "authorization",
      release: "paid",
      installments: [
        {
          code: "one",
          share: 1,
          provider_id: "pp_bank",
          due: { event: "confirmation", days: 0 },
        },
      ],
    },
  } as any;
  assert.deepEqual(
    resolveEffectivePaymentOptions(
      [{ ...mixed, default_enabled: true }],
      [],
      [],
      [],
      ["pp_stripe"],
    ).options,
    [],
  );
});
test("legacy grants retain their definition and removed definitions cannot be revived by stale overrides", () => {
  assert.deepEqual(
    resolveEffectivePaymentOptions([], [net], [], [], ["pp_bank"]).options,
    [net],
  );
  assert.deepEqual(
    resolveEffectivePaymentOptions(
      catalog,
      [],
      [{ code: "invented", enabled: true }],
      [],
      ["pp_bank"],
    ).options,
    [],
  );
});
test("buyer data cannot change server-selected Stripe instrument or capture policy", () => {
  const method = {
    ...card,
    provider_data: {
      payment_method_types: ["sepa_debit"],
      capture_method: "automatic",
      automatic_payment_methods: { enabled: false },
    },
  } as any;
  const data = paymentProviderData(method, "pp_stripe", {
    payment_method: "pm_123",
    payment_method_types: ["card"],
    capture_method: "manual",
    off_session: true,
    outcome: "approved",
    id: "pi_foreign",
    status: "succeeded",
    customer: "cus_foreign",
  });
  assert.equal(data.payment_method, "pm_123");
  assert.deepEqual(data.payment_method_types, ["sepa_debit"]);
  assert.equal(data.capture_method, "automatic");
  assert.equal(data.off_session, undefined);
  assert.equal(data.id, undefined);
  assert.equal(data.status, undefined);
  assert.equal(data.customer, undefined);
});
test("late status is computed at read time without a hidden one-day grace period", () => {
  const now = Date.parse("2026-10-28T12:00:00.000Z");
  assert.equal(
    installmentStatus(
      { amount: 50, paid: 0, due_at: "2026-10-28T11:59:59.000Z" },
      false,
      now,
    ),
    "overdue",
  );
  assert.equal(
    installmentStatus(
      { amount: 50, paid: 20, due_at: "2026-10-28T11:59:59.000Z" },
      false,
      now,
    ),
    "overdue",
  );
  assert.equal(
    installmentStatus(
      { amount: 50, paid: 0, due_at: "2026-10-28T12:00:00.000Z" },
      false,
      now,
    ),
    "due",
  );
  assert.equal(
    installmentStatus({ amount: 50, paid: 50, due_at: null }, false, now),
    "paid",
  );
  assert.equal(
    installmentStatus({ amount: 50, paid: 0, due_at: null }, false, now),
    "planned",
  );
  assert.equal(
    installmentStatus({ amount: 50, paid: 0, due_at: null }, true, now),
    "canceled",
  );
});

test("effective policy binds resource to company, changes token on terms edits and freezes accepted-order writes", async () => {
  const { getPaymentPolicy, paymentResource } = await import(
    "../src/lib/policy.ts"
  );
  const catalogRow: any = {
    id: "catalog",
    scope: "shop",
    version: 1,
    methods: catalog,
  };
  let native: any = {
    id: "draft",
    is_draft_order: true,
    metadata: { b2b_context: { company_id: "A" } },
  };
  const service = {
    listCompanyPaymentPolicies: async () => [],
    listPaymentShopCatalogs: async () => [catalogRow],
    listPaymentPolicyOverrides: async (f: any) =>
      f.scope === "order:draft"
        ? [
            {
              id: "rule",
              company_id: "A",
              resource_id: "draft",
              version: 1,
              overrides: [{ code: "net30", enabled: true }],
            },
          ]
        : [],
  };
  const scope: any = {
    resolve: (name: string) =>
      ({
        b2b_core: { retrieveCompany: async () => ({ id: "A" }) },
        b2b_company_payment_options: service,
        payment: {
          listPaymentProviders: async () => [
            { id: "pp_stripe", is_enabled: true },
            { id: "pp_bank", is_enabled: true },
          ],
        },
        query: { graph: async () => ({ data: [native] }) },
      })[name],
  };
  const first = await getPaymentPolicy(scope, "A", "draft");
  assert.deepEqual(
    first.payment_options.map((m) => m.code),
    ["card", "net30"],
  );
  assert.equal(first.provenance.options.net30, "resource");
  assert.deepEqual(
    (await getPaymentPolicy(scope, "A")).payment_options.map((m) => m.code),
    ["card"],
  );
  catalogRow.methods = [
    { ...card, label: "Updated card", default_enabled: true },
    { ...net, default_enabled: false },
  ];
  assert.notEqual(
    (await getPaymentPolicy(scope, "A", "draft")).provenance.token,
    first.provenance.token,
  );
  native.is_draft_order = false;
  await assert.rejects(paymentResource(scope, "A", "draft", true), /frozen/);
  native.metadata.b2b_context.company_id = "B";
  await assert.rejects(
    getPaymentPolicy(scope, "A", "draft"),
    /not available in this company/,
  );
});
