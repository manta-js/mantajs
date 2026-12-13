import assert from "node:assert/strict";
import test from "node:test";
import {
  withdraw,
  reject,
  requestChange,
  adminDetail,
  publish,
} from "../../src/negotiation/lib/api";
import {
  nativeNegotiationOperation,
  nativeNegotiationHandlers,
} from "../../src/negotiation/lib/native-api";
import { assertCommercialWrite } from "../../src/negotiation/lib/commercial-write";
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
    negotiationFeatures: new Set(["quotation", "sales-proposals"]),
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
      listOrderContexts: async () => [{ company_id: "company" }],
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

const actions = [
  {
    name: "Sales withdraw",
    handler: withdraw,
    store: false,
    origin: "merchant",
    status: "published",
    target: "withdrawn",
  },
  {
    name: "Admin RFQ reject",
    handler: reject,
    store: false,
    origin: "customer",
    status: "published",
    target: "merchant_rejected",
  },
  {
    name: "Store Sales reject",
    handler: reject,
    store: true,
    origin: "merchant",
    status: "published",
    target: "customer_rejected",
  },
  {
    name: "Store request changes",
    handler: requestChange,
    store: true,
    origin: "merchant",
    status: "published",
    target: "changes_requested",
  },
] as const;
function prepare(action: any, nativeDraft: boolean) {
  const f = splitState({ nativeDraft });
  f.p.origin = action.origin;
  f.p.status = action.status;
  f.req.originalUrl = `/${action.store ? "store" : "admin"}/b2b/companies/company/quotes/rfq/action`;
  f.req.auth_context = {
    actor_type: action.store ? "customer" : "user",
    actor_id: action.store ? "buyer" : "merchant",
  };
  f.req.body = {
    revision: 3,
    ...(action.handler === withdraw ? {} : { message: "Please review" }),
  };
  f.res.setHeader = () => {};
  return f;
}
for (const action of actions) {
  for (const nativeDraft of [false, true])
    test(`${action.name} refuses native conversion or unresolved authorization before its commercial fact`, async () => {
      const f = prepare(action, nativeDraft);
      if (nativeDraft)
        (f.native.payment_collections as any[]).push({
          status: "authorized",
          authorized_amount: 100,
          payment_sessions: [],
          payments: [],
        });
      await assert.rejects(
        action.handler(f.req, f.res),
        (e: any) => e.code === "commercial_draft_recovery_required",
      );
      assert.equal(f.p.status, action.status);
      assert.equal(f.facts.length, 0);
    });
  test(`${action.name} retains the existing result on a genuine draft without finance`, async () => {
    const f = prepare(action, true);
    await action.handler(f.req, f.res);
    assert.equal(f.p.status, action.target);
    assert.equal(f.facts.length, 1);
  });
}
for (const action of [
  {
    name: "legacy offer edit",
    handler: adminDetail,
    store: false,
    origin: "merchant",
    status: "published",
  },
  {
    name: "publish",
    handler: publish,
    store: false,
    origin: "merchant",
    status: "draft",
  },
])
  test(`${action.name} refuses interrupted financial state before starting another commercial revision`, async () => {
    const f = prepare(action, true);
    f.req.body = { revision: 3 };
    (f.native.payment_collections as any[]).push({
      status: "authorized",
      authorized_amount: 100,
      payment_sessions: [],
      payments: [],
    });
    await assert.rejects(
      action.handler(f.req, f.res),
      (e: any) => e.code === "commercial_draft_recovery_required",
    );
    assert.equal(f.p.status, action.status);
    assert.equal(f.facts.length, 0);
  });

test("native editor rejects unresolved finance before its handler, while an unfunded pending edit remains usable", async () => {
  const previous = nativeNegotiationHandlers["draft-orders/edit"].POST;
  let entered = 0;
  nativeNegotiationHandlers["draft-orders/edit"].POST = async (
    _req: any,
    res: any,
  ) => {
    entered++;
    return res.json({ order: { id: "native" } });
  };
  try {
    for (const engaged of [true, false]) {
      const f = prepare(actions[0], true);
      if (engaged)
        (f.native.payment_collections as any[]).push({
          status: "authorized",
          authorized_amount: 100,
          payment_sessions: [],
          payments: [],
        });
      f.req.params = { id: "native", negotiation_id: "rfq" };
      f.req.headers = { "x-b2b-proposition-revision": "3" };
      f.req.body = {};
      if (engaged)
        await assert.rejects(
          nativeNegotiationOperation("draft-orders/edit")(f.req, f.res),
          (e: any) => e.code === "commercial_draft_recovery_required",
        );
      else await nativeNegotiationOperation("draft-orders/edit")(f.req, f.res);
      assert.equal(f.p.status, "published");
      assert.equal(f.facts.length, 0);
    }
    assert.equal(entered, 1, "only the unfunded edit enters native mutation");
  } finally {
    nativeNegotiationHandlers["draft-orders/edit"].POST = previous;
  }
});
