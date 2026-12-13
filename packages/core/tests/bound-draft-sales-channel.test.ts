import assert from "node:assert/strict";
import test from "node:test";
import { assertCompanyDraftSalesChannelMutable } from "../src/lib/drafts";
import { POST as directUpdate } from "../src/api/admin/b2b/draft-orders/[id]/route";
import { nativeNegotiationOperation } from "../src/negotiation/lib/native-api";
import registerDraftPolicy from "../src/negotiation/register-draft-policy";
import { fakePg } from "./negotiation/fake-pg";
import { isStoreVisible } from "../src/negotiation/lib/lifecycle";
import { holdsPropositionLease } from "../src/negotiation/lib/lease";

function fixture(status = "draft") {
  const facts: any[] = [];
  const p: any = { id: "proposal_A", company_id: "company_A", draft_order_id: "draft_A", origin: "merchant", stage: status === "draft" ? "preparation" : "negotiation", status, revision: 1,
    change_request: status === "changes_requested" ? "Please retain the Buyer request" : null,
    history: status === "draft" ? [] : [{ action: "published", revision: 1 }],
    published_snapshot: status === "draft" ? null : { id: "draft_A", items: [{ id: "line_A", quantity: 1 }], total: 10, currency_code: "eur" },
  };
  let channelReads = 0;
  const modules = new Map<string, any>([
    ["b2b_proposition_financial_connection", fakePg()],
    ["b2b_core", {
      listOrderContexts: async () => [{ company_id: "company_A" }],
      retrieveCompany: async () => ({ id: "company_A" }),
    }],
    ["b2b_proposition_management", {
      negotiationFeatures: new Set(["sales-proposals"]),
      retrieveProposition: async () => p,
      applyCommercialFact: async (input: any) => {
        assert.ok(holdsPropositionLease("proposal_A"));
        facts.push(structuredClone(input));
        Object.assign(p, input.update);
        return { proposition: p };
      },
      listPropositions: async (filter: any) => {
        assert.equal(filter.draft_order_id, "draft_A");
        assert.ok(holdsPropositionLease("draft:draft_A"), "both write paths keep the adoption lease");
        if (status !== "draft") assert.ok(holdsPropositionLease("proposal_A"), "published preflight remains under the proposition lease");
        return [p];
      },
    }],
    ["query", { graph: async (input: any) => {
      if (input.entity === "sales_channel") { channelReads++; throw Error("No directory read before immutable-channel refusal"); }
      assert.equal(input.entity, "order");
      return { data: [{ id: "draft_A", is_draft_order: true, payment_collections: [] }] };
    } }],
  ]);
  const scope = {
    hasRegistration: (key: string) => modules.has(key),
    resolve: (key: string) => { assert.ok(modules.has(key), `Unexpected write boundary ${key}`); return modules.get(key); },
    register: (entries: any) => { for (const [key, resolver] of Object.entries(entries)) modules.set(key, (resolver as any).resolve()); },
  } as any;
  registerDraftPolicy({ container: scope });
  return { p, scope, facts, channelReads: () => channelReads };
}
for (const path of ["direct", "negotiation"] as const) {
  for (const channel of ["channel_current", "channel_other"]) {
    test(`${path} channel update refuses a bound preparatory draft before native writes (${channel})`, async () => {
      const f = fixture();
      const req = {
        scope: f.scope, method: "POST", query: {},
        originalUrl: path === "direct" ? "/admin/b2b/draft-orders/draft_A" : "/admin/b2b/negotiations/proposal_A/native/draft-orders/draft_A",
        params: { id: "draft_A", negotiation_id: "proposal_A" },
        auth_context: { actor_type: "user", actor_id: "merchant_A" },
        body: { sales_channel_id: channel }, headers: { "x-b2b-proposition-revision": "1" },
      } as any;
      const res = { setHeader() {}, json() { throw Error("No successful mutation response expected"); } } as any;
      await assert.rejects((path === "direct" ? directUpdate : nativeNegotiationOperation("draft-orders"))(req, res), (error: any) => {
        assert.equal(error.code, "negotiation_sales_channel_immutable");
        assert.equal(error.type, "invalid_data");
        assert.match(error.message, /Changing a proposal sales channel is not supported/);
        assert.ok(!error.message.includes("proposal_A"));
        return true;
      });
      assert.equal(f.channelReads(), 0);
      assert.equal(f.p.revision, 1);
      assert.equal(f.p.stage, "preparation");
    });
  }
}

test("optional engine absence and confirmed absence of a linked proposition leave unbound drafts editable", async () => {
  await assertCompanyDraftSalesChannelMutable({ hasRegistration: () => false, resolve() { throw Error("Optional engine must not load"); } } as any, "draft_A");
  await assertCompanyDraftSalesChannelMutable({ hasRegistration: () => true, resolve: () => ({ listPropositions: async (filter: any, config: any) => {
    assert.deepEqual(filter, { draft_order_id: "draft_A" });
    assert.deepEqual(config, { take: 1, select: ["id"] });
    return [];
  } }) } as any, "draft_A");
});
test("any existing negotiation binding and unreadable registered ownership fail closed", async () => {
  for (const engine of [undefined, {}, { listPropositions: async () => null }, { listPropositions: async () => { throw Error("Ownership unavailable"); } }, { listPropositions: async () => [{ id: "foreign_proposal" }] }]) {
    await assert.rejects(assertCompanyDraftSalesChannelMutable({ hasRegistration: () => true, resolve: () => engine } as any, "draft_A"));
  }
});

for (const status of ["published", "changes_requested"]) {
  for (const channel of ["channel_current", "channel_other"]) {
    for (const source of ["body", "validatedBody"]) {
      test(`${status} channel refusal preflights ${source} before any commercial fact (${channel})`, async () => {
        const f = fixture(status);
        const before = structuredClone(f.p);
        assert.equal(isStoreVisible(f.p), true);
        const req = {
          scope: f.scope, method: "POST", query: {},
          originalUrl: "/admin/b2b/negotiations/proposal_A/native/draft-orders/draft_A",
          params: { id: "draft_A", negotiation_id: "proposal_A" },
          auth_context: { actor_type: "user", actor_id: "merchant_A" },
          body: {}, [source]: { sales_channel_id: channel },
          headers: { "x-b2b-proposition-revision": "1" },
        } as any;
        await assert.rejects(nativeNegotiationOperation("draft-orders")(req, { setHeader() {}, json() { throw Error("No successful write expected"); } } as any), (error: any) => error.code === "negotiation_sales_channel_immutable");
        assert.deepEqual(f.facts, [], "a rejected read-only field cannot stage another revision");
        assert.deepEqual(f.p, before, "status, revision, stage, request, history and published snapshot stay intact");
        assert.equal(f.channelReads(), 0);
        assert.equal(isStoreVisible(f.p), true);
      });
    }
  }
}
