import { test } from "node:test";
import assert from "node:assert/strict";
import { buildSchedule } from "../src/lib/schedule.ts";
import {
  prepareOrderSchedule,
  commitOrderSchedule,
  getOrderSchedule,
  reconcileOrderSchedule,
  recordScheduleEvent,
  validateOrderCompany,
  prepareInitialPayment,
  cancelInitialPayment,
} from "../src/lib/order-schedule.ts";
const anchor = "2026-10-28T12:00:00.000Z";
const method = {
  code: "deposit",
  label: "Deposit",
  provider_id: "pp_card",
  kind: "immediate",
  terms: {
    confirmation: "authorization",
    release: "paid",
    installments: [
      { code: "deposit", share: 30, due: { event: "confirmation", days: 0 } },
      {
        code: "balance",
        share: 70,
        provider_id: "pp_bank",
        due: { event: "invoice", days: 30 },
      },
    ],
  },
} as any;
function fixture() {
  const tables: Record<string, any[]> = {
    schedules: [],
    installments: [],
    requests: [],
    allocations: [],
    events: [],
  };
  let next = 0;
  const o: any = {
    id: "order",
    currency_code: "eur",
    total: 500,
    status: "pending",
    metadata: { b2b_context: { company_id: "A" } },
    summary: { pending_difference: 500 },
    payment_collections: [],
  };
  const collections: Record<string, any> = {};
  let bound = true,
    allowed = true;
  const match = (row: any, f: any) =>
    Object.entries(f).every(([k, v]) =>
      Array.isArray(v) ? v.includes(row[k]) : row[k] === v,
    );
  const svc: any = {
    listPaymentShopCatalogs: async () => [],
    listPaymentPolicyOverrides: async () => [],
    listCompanyPaymentPolicies: async () => [{ methods: [method], version: 1 }],
  };
  for (const [plural, table] of [
    ["OrderPaymentSchedules", "schedules"],
    ["PaymentInstallments", "installments"],
    ["PaymentRequests", "requests"],
    ["PaymentAllocations", "allocations"],
    ["PaymentScheduleEvents", "events"],
  ] as const) {
    svc["list" + plural] = async (f: any = {}) =>
      tables[table].filter((r) => match(r, f));
    svc["create" + plural] = async (v: any) => {
      const r = {
        id: "id" + ++next,
        revision: 1,
        status: table === "schedules" ? "active" : "planned",
        ...v,
      };
      tables[table].push(r);
      return r;
    };
    svc["update" + plural] = async (v: any) => {
      const r = tables[table].find((r) => r.id === v.id);
      Object.assign(r, v);
      return r;
    };
    svc["delete" + plural] = async (ids: any) => {
      tables[table] = tables[table].filter(
        (r) => !(Array.isArray(ids) ? ids : [ids]).includes(r.id),
      );
    };
  }
  const scope = {
    resolve: (key: string) =>
      (
        ({
          b2b_company_payment_options: svc,
          b2b_core: {
            retrieveCompany: async () => ({ id: "A", status: "active" }),
            listOrderContexts: async (f: any) =>
              bound && f.company_id === "A"
                ? [{ order_id: "order", company_id: "A" }]
                : [],
            listBuyers: async () =>
              allowed
                ? [{ company_id: "A", customer_id: "alice", active: true }]
                : [],
          },
          payment: {
            listPaymentProviders: async () =>
              ["pp_card", "pp_bank"].map((id) => ({ id, is_enabled: true })),
          },
          customer: { retrieveCustomer: async () => ({ id: "alice" }) },
          locking: { execute: async (_key: any, fn: any) => fn() },
          query: {
            graph: async (q: any) => ({
              data:
                q.entity === "order"
                  ? [o]
                  : q.entity === "payment_collection"
                    ? [collections[q.filters.id]].filter(Boolean)
                    : [],
            }),
          },
        }) as any
      )[key],
  } as any;
  return {
    scope,
    tables,
    o,
    collections,
    setBound: (v: boolean) => (bound = v),
    setAllowed: (v: boolean) => (allowed = v),
  };
}
test("prepare/commit snapshot is idempotent and changing company agreement does not rewrite order", async () => {
  const f = fixture();
  const p = await prepareOrderSchedule(f.scope, {
    company_id: "A",
    method_code: "deposit",
    total: 500,
    currency_code: "eur",
    anchor,
  });
  const view = await commitOrderSchedule(f.scope, {
    order_id: "order",
    company_id: "A",
    prepared: p,
  });
  assert.equal(view.installments.length, 2);
  assert.equal(view.installments[0].amount, 150);
  await commitOrderSchedule(f.scope, {
    order_id: "order",
    company_id: "A",
    prepared: p,
  });
  assert.equal(f.tables.schedules.length, 1);
  assert.equal(f.tables.installments.length, 2);
  const altered = { ...p, schedule: { ...p.schedule, total: 999 } };
  await assert.rejects(
    commitOrderSchedule(f.scope, {
      order_id: "order",
      company_id: "A",
      prepared: altered,
    }),
    /Invalid prepared/,
  );
});
test("reconciliation partial200/500 native captures dedupe, refund follows native total, order edits preserve captured sum", async () => {
  const f = fixture();
  const full = { ...method, terms: undefined };
  const built = buildSchedule(full, 500, "eur", anchor);
  f.tables.schedules.push({
    id: "s",
    order_id: "order",
    company_id: "A",
    agreement_version: 1,
    snapshot: built,
    native_total: 500,
    currency_code: "eur",
    status: "active",
    revision: 1,
  });
  f.tables.installments.push({
    id: "i",
    schedule_id: "s",
    code: "full",
    amount: 500,
    paid: 0,
    provider_id: "pp_card",
    due_event: "confirmation",
    due_at: anchor,
    status: "due",
  });
  f.tables.requests.push({
    id: "r",
    order_id: "order",
    request_key: "one",
    amount: 200,
    payment_collection_id: "pc",
    status: "pending",
    allocation_plan: [{ code: "full", amount: 200 }],
  });
  f.collections.pc = {
    id: "pc",
    status: "completed",
    payments: [
      { id: "p", captures: [{ id: "cap", amount: 200 }], refunds: [] },
    ],
  };
  let view = await reconcileOrderSchedule(f.scope, "order");
  assert.equal(view.totals.paid, 200);
  assert.equal(view.totals.remaining, 300);
  await reconcileOrderSchedule(f.scope, "order");
  assert.equal(f.tables.allocations.length, 1);
  f.o.total = 600;
  view = await reconcileOrderSchedule(f.scope, "order");
  assert.equal(view.installments[0].paid, 200);
  assert.equal(view.installments[0].amount, 600);
  assert.equal(view.totals.remaining, 400);
  f.o.total = 550;
  f.collections.pc.payments[0].refunds.push({ id: "ref", amount: 50 });
  view = await reconcileOrderSchedule(f.scope, "order");
  assert.equal(view.totals.paid, 150);
  assert.equal(view.totals.remaining, 400);
  await reconcileOrderSchedule(f.scope, "order");
  assert.equal(f.tables.allocations.length, 2);
});
test("invoice event sets net days once, replay mismatches reject; current company revocation denies schedule access", async () => {
  const f = fixture();
  const p = await prepareOrderSchedule(f.scope, {
    company_id: "A",
    method_code: "deposit",
    total: 500,
    currency_code: "eur",
    anchor,
  });
  await commitOrderSchedule(f.scope, {
    order_id: "order",
    company_id: "A",
    prepared: p,
  });
  const data = {
    company_id: "A",
    order_id: "order",
    event: "invoice" as const,
    at: anchor,
    idempotency_key: "invoice1",
    actor_id: "admin",
  };
  let view = await recordScheduleEvent(f.scope, data);
  assert.equal(
    new Date(view.installments[1].due_at!).toISOString(),
    "2026-11-27T12:00:00.000Z",
  );
  await recordScheduleEvent(f.scope, data);
  assert.equal(f.tables.events.length, 1);
  await assert.rejects(
    recordScheduleEvent(f.scope, { ...data, at: "2026-10-29T12:00:00.000Z" }),
    /reused/,
  );
  await validateOrderCompany(f.scope, "A", "order", "alice");
  f.setAllowed(false);
  await assert.rejects(
    validateOrderCompany(f.scope, "A", "order", "alice"),
    /Company access/,
  );
  f.setBound(false);
  await assert.rejects(
    validateOrderCompany(f.scope, "A", "order"),
    /not available/,
  );
});
test("native edit orphan full-balance collections are canceled while native externally captured payments are allocated", async () => {
  const f = fixture();
  const p = await prepareOrderSchedule(f.scope, {
    company_id: "A",
    method_code: "deposit",
    total: 500,
    currency_code: "eur",
    anchor,
  });
  await commitOrderSchedule(f.scope, {
    order_id: "order",
    company_id: "A",
    prepared: p,
  });
  f.o.payment_collections = [{ id: "orphan" }, { id: "external" }];
  f.collections.orphan = {
    id: "orphan",
    amount: 500,
    status: "not_paid",
    payments: [],
    payment_sessions: [],
  };
  f.collections.external = {
    id: "external",
    amount: 200,
    status: "completed",
    payments: [
      { id: "p", captures: [{ id: "cap", amount: 200 }], refunds: [] },
    ],
    payment_sessions: [],
  };
  const original = f.scope.resolve;
  const payment = f.scope.resolve("payment");
  f.scope.resolve = (k: string) => (k === "payment" ? payment : original(k));
  payment.updatePaymentCollections = async (id: string, patch: any) =>
    Object.assign(f.collections[id], patch);
  const view = await reconcileOrderSchedule(f.scope, "order");
  assert.equal(f.collections.orphan.status, "canceled");
  assert.equal(view.totals.paid, 200);
  assert.equal(view.totals.remaining, 300);
  assert.equal(f.tables.requests.length, 1);
});
test("initial declined retry refreshes provider data, authorized session is preserved, compensation starts a fresh attempt", async () => {
  const f = fixture();
  const prepared = await prepareOrderSchedule(f.scope, {
    company_id: "A",
    method_code: "deposit",
    total: 500,
    currency_code: "eur",
    anchor,
  });
  const session: any = {
    id: "session",
    status: "error",
    provider_id: "pp_card",
    data: { outcome: "declined" },
  };
  const request: any = {
    id: "request",
    order_id: "order",
    request_key: "order:initial:pp_card",
    amount: 150,
    currency_code: "eur",
    provider_id: "pp_card",
    allocation_plan: [{ code: "deposit", amount: 150 }],
    payment_collection_id: "pc",
    payment_session_id: "session",
    status: "pending",
  };
  f.tables.requests.push(request);
  f.collections.pc = {
    id: "pc",
    amount: 150,
    status: "awaiting",
    payments: [],
  };
  const original = f.scope.resolve;
  const payment = f.scope.resolve("payment");
  let updates = 0,
    deleted = 0;
  payment.updatePaymentSession = async (v: any) => {
    updates++;
    Object.assign(session, v);
    return session;
  };
  payment.deletePaymentSession = async () => {
    deleted++;
  };
  payment.updatePaymentCollections = async (id: string, v: any) =>
    Object.assign(f.collections[id], v);
  f.scope.resolve = (k: string) =>
    k === "payment"
      ? payment
      : k === "query"
        ? {
            graph: async (q: any) =>
              q.entity === "payment_session"
                ? { data: [session] }
                : original("query").graph(q),
          }
        : original(k);
  let initial = await prepareInitialPayment(
    f.scope,
    "order",
    prepared,
    "alice",
    { outcome: "approved" },
  );
  assert.equal(initial.amount, 150);
  assert.equal(initial.session.data.outcome, "approved");
  assert.equal(updates, 1);
  session.status = "authorized";
  await prepareInitialPayment(f.scope, "order", prepared, "alice", {
    outcome: "declined",
  });
  assert.equal(updates, 1);
  await cancelInitialPayment(f.scope, "order", ["request"]);
  assert.equal(request.status, "canceled");
  assert.equal(deleted, 1);
  f.tables.requests.push({
    ...request,
    id: "request2",
    request_key: "order:initial:pp_card:2",
    status: "pending",
    payment_session_id: "session2",
  });
  session.id = "session2";
  session.status = "pending";
  f.collections.pc.status = "awaiting";
  initial = await prepareInitialPayment(f.scope, "order", prepared, "alice", {
    outcome: "approved",
  });
  assert.equal(initial.payments[0].request.id, "request2");
});

test("native subminor tax total survives prepare, initial order match, commit and reconcile", async () => {
  const f = fixture();
  f.o.total = 96.012;
  const p = await prepareOrderSchedule(f.scope, {
    company_id: "A",
    method_code: "deposit",
    total: f.o.total,
    currency_code: "eur",
    anchor,
  });
  const view = await commitOrderSchedule(f.scope, {
    order_id: "order",
    company_id: "A",
    prepared: p,
  });
  assert.equal(view.totals.total, 96.01);
  assert.equal(view.totals.remaining, 96.01);
  f.o.total = 108.018;
  const updated = await reconcileOrderSchedule(f.scope, "order");
  assert.equal(updated.totals.total, 108.02);
});

test("replaying a persisted event repairs an interrupted installment date update", async () => {
  const f = fixture();
  const prepared = await prepareOrderSchedule(f.scope, {
    company_id: "A",
    method_code: "deposit",
    total: 500,
    currency_code: "eur",
    anchor,
  });
  await commitOrderSchedule(f.scope, {
    order_id: "order",
    company_id: "A",
    prepared,
  });
  const service = f.scope.resolve("b2b_company_payment_options");
  const update = service.updatePaymentInstallments;
  let failed = false;
  service.updatePaymentInstallments = async (data: any) => {
    if (data.due_at && !failed) {
      failed = true;
      throw new Error("Synthetic date persistence failure");
    }
    return update(data);
  };
  const event = {
    company_id: "A",
    order_id: "order",
    event: "invoice" as const,
    at: anchor,
    idempotency_key: "interrupted-invoice",
    actor_id: "merchant",
  };
  await assert.rejects(
    recordScheduleEvent(f.scope, event),
    /Synthetic date persistence failure/,
  );
  assert.equal(f.tables.events.length, 1);
  assert.equal(f.tables.installments[1].due_at, null);
  const repaired = await recordScheduleEvent(f.scope, event);
  assert.equal(
    new Date(repaired.installments[1].due_at!).toISOString(),
    "2026-11-27T12:00:00.000Z",
  );
  assert.equal(f.tables.events.length, 1);
});
test("a prepared quote exception cannot be reused for a different native draft", async () => {
  const f = fixture();
  const p = await prepareOrderSchedule(f.scope, {
    company_id: "A",
    method_code: "deposit",
    total: 500,
    currency_code: "eur",
    anchor,
    resource_id: "order",
  });
  await assert.rejects(
    commitOrderSchedule(f.scope, {
      company_id: "A",
      order_id: "another",
      prepared: p,
    }),
    /resource mismatch/,
  );
  await assert.rejects(
    prepareInitialPayment(f.scope, "another", p, "alice", {}),
    /resource mismatch/,
  );
});

test("shop bank preparation defaults cannot relax explicit company paid terms", async () => {
  let terms: any = {
    confirmation: "commitment",
    release: "paid",
    installments: [{ code: "all", share: 1, due: { event: "confirmation" } }],
  };
  let release = "accepted";
  const service = {
    listCompanyPaymentPolicies: async () => [
      {
        version: 1,
        methods: [
          {
            code: "bank",
            label: "Virement",
            kind: "deferred",
            provider_id: "pp_bank-transfer_bank",
            ...(terms ? { terms } : {}),
          },
        ],
      },
    ],
    listPaymentShopCatalogs: async () => [],
    listPaymentPolicyOverrides: async () => [],
    listBankTransferSettings: async () => [
      { settings: { enabled: true, release } },
    ],
  };
  const modules: any = {
    bank_transfer: {
      listBankTransferSettings: async () => [{ settings: { enabled: true } }],
    },
    b2b_company_payment_options: service,
    b2b_core: { retrieveCompany: async () => ({ id: "A" }) },
    payment: {
      listPaymentProviders: async () => [
        { id: "pp_bank-transfer_bank", is_enabled: true },
      ],
    },
    locking: { execute: async (_key: any, fn: any) => fn() },
  };
  const scope: any = {
    hasRegistration: (name: string) => name === "bank_transfer",
    resolve: (key: string) => modules[key],
  };
  const prepare = () =>
    prepareOrderSchedule(scope, {
      company_id: "A",
      method_code: "bank",
      total: 100,
      currency_code: "eur",
      anchor,
    });
  assert.equal((await prepare()).schedule.release, "paid");
  terms = undefined;
  assert.equal((await prepare()).schedule.release, "commitment");
  release = "funds";
  assert.equal((await prepare()).schedule.release, "paid");
});
