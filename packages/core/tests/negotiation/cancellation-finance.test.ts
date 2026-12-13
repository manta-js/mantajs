import assert from "node:assert/strict";
import test from "node:test";
import { cancel, reject } from "../../src/negotiation/lib/api";
import { assertCommercialWrite } from "../../src/negotiation/lib/commercial-write";
import { assertCommercialDraftMutable } from "../../src/negotiation/lib/commercial-draft-guard";
import { withPropositionLease } from "../../src/negotiation/lib/lease";
import { holdsPropositionLease } from "../../src/negotiation/lib/lease";
import { fakePg } from "./fake-pg";

function splitState({
  nativeDraft = false,
  status = "published",
  pendingEdit = false,
} = {}) {
  const p: any = {
    id: "rfq",
    company_id: "company",
    draft_order_id: "native",
    origin: "customer",
    status,
    revision: 3,
    stage: status === "cancelled" ? "closed" : "negotiation",
    engaged_at: new Date("2026-01-01"),
    order_id: null,
    published_snapshot: {
      id: "native",
      items: [],
      total: 100,
      currency_code: "eur",
    },
    history: [
      {
        action: status === "cancelled" ? "cancelled" : "published",
        revision: 3,
      },
    ],
  };
  const native = {
    id: "native",
    status: nativeDraft ? "draft" : "pending",
    is_draft_order: nativeDraft,
    items: [],
    total: 100,
    currency_code: "eur",
    payment_collections: [],
  };
  const facts: any[] = [];
  const engine = {
    negotiationFeatures: new Set(["quotation"]),
    retrieveProposition: async () => p,
    listPropositionPlacementAttempts: async () => [], listPropositionAcceptances: async () => [], listQuoteMessages: async () => [],
    applyCommercialFact: async (input: any) => {
      assert.equal(holdsPropositionLease(p.id), true);
      assertCommercialWrite(p, input.update, input.expect, false);
      facts.push(structuredClone(input));
      Object.assign(p, input.update);
      return { proposition: p };
    },
  };
  const modules: any = {
    __pg_connection__: fakePg(), b2b_proposition_financial_connection: fakePg(),
    locking: { execute: async (_key: string, job: any) => job() },
    customer: { retrieveCustomer: async (id: string) => ({ id }) },
    b2b_core: {
      retrieveCompany: async () => ({ id: "company", status: "active" }),
      listBuyers: async () => [
        { company_id: "company", customer_id: "buyer", active: true },
      ],
    },
    b2b_proposition_management: engine,
    query: { graph: async () => ({ data: [native] }) },
    order: {
      retrieveOrder: async () => native,
      listOrderChanges: async () =>
        pendingEdit ? [{ id: "change", status: "pending" }] : [],
    },
  };
  const req: any = {
    method: "POST",
    originalUrl: "/store/b2b/companies/company/quotes/rfq/cancel",
    params: { company_id: "company", quote_id: "rfq" },
    body: { revision: 3 },
    auth_context: { actor_id: "buyer", actor_type: "customer" },
    scope: {
      hasRegistration: () => false,
      resolve: (key: string) => {
        assert.ok(modules[key], `Unexpected boundary ${key}`);
        return modules[key];
      },
    },
  };
  return { p, native, facts, req, res: { json: (body: any) => body } as any };
}
for (const [label, handler] of [
  ["explicit RFQ cancel", cancel],
  ["legacy Store RFQ reject", reject],
] as const) {
  test(`${label} refuses published proposition whose native Order is already converted`, async () => {
    const f = splitState();
    f.req.originalUrl = f.req.originalUrl.replace(
      /cancel$/,
      handler === reject ? "reject" : "cancel",
    );
    await assert.rejects(() => handler(f.req, f.res));
    assert.equal(f.p.status, "published");
    assert.equal(f.native.is_draft_order, false);
    assert.equal(f.facts.length, 0);
  });
}
test("ordinary uncommitted draft remains cancellable while a native editor is pending", async () => {
  const f = splitState({ nativeDraft: true, pendingEdit: true });
  await cancel(f.req, f.res);
  assert.equal(f.p.status, "cancelled");
  assert.equal(f.facts.length, 1);
  assert.equal(f.native.is_draft_order, true);
});
test("authorized closed retry preserves its first decision even if native state later differs", async () => {
  const f = splitState({ nativeDraft: false, status: "cancelled" });
  const before = structuredClone(f.p.history);
  await cancel(f.req, f.res);
  assert.equal(f.facts.length, 0);
  assert.deepEqual(f.p.history, before);
});

for (const collection of [
  {
    status: "not_paid",
    payment_sessions: [{ id: "session", status: "pending" }],
    payments: [],
  },
  {
    status: "authorized",
    authorized_amount: 100,
    captured_amount: 0,
    refunded_amount: 0,
    payment_sessions: [],
    payments: [],
  },
  {
    status: "completed",
    authorized_amount: 100,
    captured_amount: 100,
    refunded_amount: 0,
    payment_sessions: [],
    payments: [],
  },
])
  test("RFQ cancellation refuses an unresolved native payment attempt before commercial commit", async () => {
    const f = splitState({ nativeDraft: true });
    (f.native.payment_collections as any[]).push(collection);
    await assert.rejects(
      cancel(f.req, f.res),
      (e: any) => e.code === "commercial_draft_recovery_required",
    );
    assert.equal(f.p.status, "published");
    assert.equal(f.facts.length, 0);
  });

test("unreadable native state fails closed without a cancellation fact", async () => {
  const f = splitState({ nativeDraft: true });
  f.req.scope.resolve("query").graph = async () => {
    throw new Error("read unavailable");
  };
  await assert.rejects(
    cancel(f.req, f.res),
    (e: any) => e.code === "commercial_draft_recovery_required",
  );
  assert.equal(f.p.status, "published");
  assert.equal(f.facts.length, 0);
});

for (const [moduleKey, data] of [
  [
    "b2b_company_payment_options",
    {
      listOrderPaymentSchedules: async () => [],
      listPaymentRequests: async () => [{ status: "creating" }],
    },
  ],
  [
    "b2b_company_payment_options",
    {
      listOrderPaymentSchedules: async () => [{ status: "active" }],
      listPaymentRequests: async () => [],
    },
  ],
  [
    "bank_transfer",
    {
      listBankTransferSubmissions: async () => [
        { committed: false, status: "pending" },
      ],
    },
  ],
] as const)
  test("configured financial module blocks closure of its unresolved attempt", async () => {
    const f = splitState({ nativeDraft: true });
    const resolve = f.req.scope.resolve;
    f.req.scope.hasRegistration = (key: string) => key === moduleKey;
    f.req.scope.resolve = (key: string) =>
      key === moduleKey ? data : resolve(key);
    await assert.rejects(
      reject(f.req, f.res),
      (e: any) => e.code === "commercial_draft_recovery_required",
    );
    assert.equal(f.p.status, "published");
    assert.equal(f.facts.length, 0);
  });

for (const collection of [
  { payment_sessions: [], payments: [] },
  {
    status: "not_paid",
    authorized_amount: 0,
    captured_amount: 0,
    refunded_amount: 0,
    payment_sessions: [],
    payments: [],
  },
  {
    status: "canceled",
    authorized_amount: 100,
    captured_amount: 0,
    refunded_amount: 0,
    payment_sessions: [{ status: "canceled" }],
    payments: [{ canceled_at: "2026-01-01", captures: [], refunds: [] }],
  },
])
  test("a blank unpaid collection or fully canceled authorization history does not block ordinary RFQ cancellation", async () => {
    const f = splitState({ nativeDraft: true });
    (f.native.payment_collections as any[]).push(collection);
    await cancel(f.req, f.res);
    assert.equal(f.p.status, "cancelled");
    assert.equal(f.facts.length, 1);
  });

test("refunded but uncleared native financial artifacts still require recovery, not terminal closure", async () => {
  const f = splitState({ nativeDraft: true });
  (f.native.payment_collections as any[]).push({
    status: "completed",
    authorized_amount: 100,
    captured_amount: 100,
    refunded_amount: 100,
    payment_sessions: [{ status: "authorized" }],
    payments: [
      {
        captured_at: "2026-01-01",
        captures: [{ amount: 100 }],
        refunds: [{ amount: 100 }],
      },
    ],
  });
  await assert.rejects(
    cancel(f.req, f.res),
    (e: any) => e.code === "commercial_draft_recovery_required",
  );
  assert.equal(f.p.status, "published");
  assert.equal(f.facts.length, 0);
});

test("configured canceled CPO history and a Bank proof without submission are not a live commitment", async () => {
  const f = splitState({ nativeDraft: true });
  const resolve = f.req.scope.resolve;
  const modules: any = {
    b2b_company_payment_options: {
      listOrderPaymentSchedules: async (filter: any, config: any) =>
        [{ id: "old_schedule", status: "canceled" }]
          .filter((row) => row.status !== filter.status.$ne)
          .slice(0, config.take),
      listPaymentRequests: async (filter: any, config: any) =>
        [{ id: "old_request", status: "canceled" }]
          .filter((row) => row.status !== filter.status.$ne)
          .slice(0, config.take),
    },
    bank_transfer: {
      listBankTransferSubmissions: async () => [],
      listBankTransferProofs: async () => {
        throw new Error("Proof is not a financial commitment");
      },
    },
  };
  f.req.scope.hasRegistration = (key: string) => key in modules;
  f.req.scope.resolve = (key: string) => modules[key] ?? resolve(key);
  await withPropositionLease(f.req.scope, "rfq", () =>
    assertCommercialDraftMutable(f.req.scope, f.p),
  );
  assert.equal(f.p.status, "published");
  assert.equal(f.facts.length, 0, "guard is read-only");
});

test("configured financial read errors and missing native draft flag fail closed", async () => {
  for (const moduleKey of ["b2b_company_payment_options", "bank_transfer"]) {
    const f = splitState({ nativeDraft: true });
    const resolve = f.req.scope.resolve;
    f.req.scope.hasRegistration = (key: string) => key === moduleKey;
    f.req.scope.resolve = (key: string) => {
      if (key === moduleKey) throw new Error("configured module unavailable");
      return resolve(key);
    };
    await assert.rejects(
      cancel(f.req, f.res),
      (e: any) => e.code === "commercial_draft_recovery_required",
    );
    assert.equal(f.facts.length, 0);
  }
  const f = splitState({ nativeDraft: true });
  delete (f.native as any).is_draft_order;
  await assert.rejects(
    cancel(f.req, f.res),
    (e: any) => e.code === "commercial_draft_recovery_required",
  );
  assert.equal(f.facts.length, 0);
});

test("cancelled replay performs no new financial read after access and revision validation", async () => {
  const f = splitState({ status: "cancelled" });
  f.req.scope.resolve("query").graph = async () => {
    throw new Error("No native read on no-op replay");
  };
  await cancel(f.req, f.res);
  assert.equal(f.facts.length, 0);
});

test("Admin cancellation also refuses a converted native Order before changing the RFQ", async () => {
  const f = splitState();
  f.req.originalUrl = "/admin/b2b/companies/company/quotes/rfq/cancel";
  f.req.auth_context = { actor_type: "user", actor_id: "merchant" };
  await assert.rejects(
    cancel(f.req, f.res),
    (e: any) => e.code === "commercial_draft_recovery_required",
  );
  assert.equal(f.p.status, "published");
  assert.equal(f.facts.length, 0);
});

test("public cancellation cannot miss the 101st active CPO request behind canceled history", async () => {
  const f = splitState({ nativeDraft: true });
  const resolve = f.req.scope.resolve;
  const requests = Array.from({ length: 100 }, (_, i) => ({
    id: `old_${i}`,
    status: "canceled",
  }));
  requests.push({ id: "live_101", status: "creating" });
  const cpo = {
    listOrderPaymentSchedules: async () => [],
    listPaymentRequests: async (
      filter: any,
      config: any = { take: 100, skip: 0 },
    ) => {
      const matching = filter.status?.$ne
        ? requests.filter((row) => row.status !== filter.status.$ne)
        : requests;
      return matching.slice(
        config.skip ?? 0,
        (config.skip ?? 0) + (config.take ?? 100),
      );
    },
  };
  f.req.scope.hasRegistration = (key: string) =>
    key === "b2b_company_payment_options";
  f.req.scope.resolve = (key: string) =>
    key === "b2b_company_payment_options" ? cpo : resolve(key);
  await assert.rejects(
    cancel(f.req, f.res),
    (e: any) => e.code === "commercial_draft_recovery_required",
  );
  assert.equal(f.p.status, "published");
  assert.equal(f.facts.length, 0);
});

for (const missing of ["payment_sessions", "payments", "captures", "refunds"])
  test(`an omitted requested native ${missing} relationship is not an empty financial history`, async () => {
    const f = splitState({ nativeDraft: true });
    const payment: any = {
      canceled_at: "2026-01-01",
      captures: [],
      refunds: [],
    };
    const collection: any = {
      status: "canceled",
      authorized_amount: 0,
      captured_amount: 0,
      refunded_amount: 0,
      payment_sessions: [],
      payments: [payment],
    };
    if (missing === "payment_sessions" || missing === "payments")
      delete collection[missing];
    else delete payment[missing];
    (f.native.payment_collections as any[]).push(collection);
    await assert.rejects(
      cancel(f.req, f.res),
      (e: any) => e.code === "commercial_draft_recovery_required",
    );
    assert.equal(f.p.status, "published");
    assert.equal(f.facts.length, 0);
  });

test("a configured adapter ignoring the unresolved-state filter fails closed", async () => {
  const f = splitState({ nativeDraft: true });
  const resolve = f.req.scope.resolve;
  const cpo = {
    listOrderPaymentSchedules: async () => [],
    listPaymentRequests: async () => [
      { id: "ignored_filter", status: "canceled" },
    ],
  };
  f.req.scope.hasRegistration = (key: string) =>
    key === "b2b_company_payment_options";
  f.req.scope.resolve = (key: string) =>
    key === "b2b_company_payment_options" ? cpo : resolve(key);
  await assert.rejects(
    cancel(f.req, f.res),
    (e: any) => e.code === "commercial_draft_recovery_required",
  );
  assert.equal(f.p.status, "published");
  assert.equal(f.facts.length, 0);
});
