import assert from "node:assert/strict";
import test from "node:test";
import { POST as rejectQuote } from "../../src/api/store/b2b/sales-proposals/[proposition_id]/reject/route";
import {
  adminDetail,
  confirm,
  publish,
  reject,
} from "../../src/negotiation/lib/api";
import { holdsPropositionLease } from "../../src/negotiation/lib/lease";
import { fakePg } from "./fake-pg";

function fixture(origin = "customer", status = "published") {
  const p: any = {
    id: "rfq",
    company_id: "company",
    draft_order_id: "draft",
    origin,
    status,
    revision: 3,
    stage: "negotiation",
    engaged_at: new Date("2026-01-01"),
    history: [{ action: "requested", revision: 1 }],
    published_snapshot: {
      id: "draft",
      items: [{ title: "Public product" }],
      total: 100,
      currency_code: "eur",
    },
  };
  let active = true;
  const facts: any[] = [];
  const engine = {
    negotiationFeatures: new Set(["quotation", "sales-proposals"]),
    retrieveProposition: async (id: string) => {
      assert.equal(id, p.id);
      return p;
    },
    listPropositionPlacementAttempts: async () => [], listPropositionAcceptances: async () => [], listQuoteMessages: async () => [],
    applyCommercialFact: async (input: any) => {
      assert.equal(
        holdsPropositionLease(p.id),
        true,
        "decision is written under its financial lease",
      );
      assert.deepEqual(input.expect, {
        revision: p.revision,
        status: p.status,
      });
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
      retrieveCompany: async (id: string) => {
        if (id !== "company") throw new Error("Company not found");
        return { id, status: "active" };
      },
      listBuyers: async () =>
        active
          ? [{ company_id: "company", customer_id: "buyer", active: true }]
          : [],
    },
    b2b_proposition_management: engine,
    query: {
      graph: async () => ({
        data: [
          {
            id: "draft",
            is_draft_order: true,
            payment_collections: [],
            items: [],
            total: 100,
            currency_code: "eur",
          },
        ],
      }),
    },
  };
  const scope: any = {
    hasRegistration: () => false,
    resolve: (key: string) => {
      if (key === "configModule") return {plugins:[]};
      assert.ok(modules[key], `Unexpected effect ${key}`);
      return modules[key];
    },
  };
  const req = (
    store = true,
    company = "company",
    body: any = { revision: 3, message: "No longer needed" },
  ) =>
    ({
      method: "POST",
      originalUrl: `/${store ? "store" : "admin"}/b2b/companies/${company}/quotes/rfq/reject`,
      headers: { "x-manta-company-id": company },
      params: { company_id: company, proposition_id: "rfq" },
      body,
      scope,
      auth_context: {
        actor_id: store ? "buyer" : "merchant",
        actor_type: store ? "customer" : "user",
      },
    }) as any;
  const res: any = { json: (value: any) => value };
  return {
    p,
    facts,
    req,
    res,
    revoke: () => {
      active = false;
    },
  };
}

test("legacy Store RFQ reject records retained cancellation and cannot reopen or convert", async () => {
  for (const status of [
    "requested",
    "draft",
    "published",
    "changes_requested",
  ]) {
    const f = fixture("customer", status);
    const originalSnapshot = structuredClone(f.p.published_snapshot);
    const result = await rejectQuote(f.req(), f.res) as {sales_proposal:{status:string}};
    assert.equal(result.sales_proposal.status, "cancelled");
    assert.equal(f.p.history.at(-1).action, "cancelled");
    assert.equal(f.p.history.at(-1).reason, "customer_rejected");
    assert.equal(f.p.history.at(-1).message, "No longer needed");
    assert.equal(f.facts[0].fact, "cancelled");
    assert.equal(f.facts[0].actor.type, "customer");
    assert.equal(f.p.draft_order_id, "draft");
    assert.deepEqual(f.p.published_snapshot, originalSnapshot);
    await assert.rejects(
      adminDetail(f.req(false, "company", { revision: 3 }), f.res),
      /Cannot edit a cancelled/,
    );
    await assert.rejects(
      publish(f.req(false, "company", { revision: 3 }), f.res),
      /Cannot publish a cancelled/,
    );
    await assert.rejects(
      confirm(f.req(true, "company", { revision: 3 }), f.res),
      /Cannot confirm a cancelled/,
    );
    assert.equal(f.facts.length, 1);
  }
});

test("the shared legacy handler preserves the first cancellation on retry and rechecks access", async () => {
  const f = fixture();
  f.p.expires_at = "2000-01-01T00:00:00Z";
  await reject(f.req(), f.res);
  const first = structuredClone(f.p.history);
  await rejectQuote(
    f.req(true, "company", { revision: 3, message: "Different retry body" }),
    f.res,
  );
  assert.deepEqual(f.p.history, first);
  assert.equal(f.facts.length, 1);
  await assert.rejects(
    rejectQuote(f.req(true, "other_company"), f.res),
    /Company|available|not found/i,
  );
  await assert.rejects(
    rejectQuote(f.req(true, "company", { revision: 2 }), f.res),
    /revision|changed/i,
  );
  f.revoke();
  await assert.rejects(rejectQuote(f.req(), f.res), /access|available/i);
  assert.equal(f.facts.length, 1);
});

test("Store Sales Proposal refusal and Admin RFQ refusal keep their existing separate decisions", async () => {
  const sale = fixture("merchant");
  await rejectQuote(sale.req(), sale.res);
  assert.equal(sale.p.status, "customer_rejected");
  assert.equal(sale.facts[0].fact, "rejected");
  const admin = fixture("customer");
  await reject(admin.req(false), admin.res);
  assert.equal(admin.p.status, "merchant_rejected");
  assert.equal(admin.facts[0].fact, "rejected");
});
