import assert from "node:assert/strict";
import test from "node:test";
import { convertSalesProposal } from "../../src/negotiation/lib/admin-commercial";
import { confirmMerchantProposition } from "../../src/negotiation/workflows/confirm";
import { merchantPlacementKey } from "../../src/negotiation/lib/merchant-placement";
import { installDraftPaymentGuard, withMerchantDraftPlacementInvocation } from "../../src/negotiation/lib/draft-payment-guard";
import { withPropositionLease } from "../../src/negotiation/lib/lease";
import { publicSnapshot, commercialSignature } from "../../src/negotiation/lib/policy";
import { assertCommercialWrite } from "../../src/negotiation/lib/commercial-write";
import { fakePg } from "./fake-pg";
function fixture() {
 const calls: string[] = [], facts: any[] = [];
 const native: any = { id: "draft", version: 3, is_draft_order: true, status: "draft", customer_id: "contact", total: 100, currency_code: "eur", items: [{ id: "item", title: "Product", quantity: 1, unit_price: 100, requires_shipping: true }], shipping_methods: [], payment_collections: [], metadata: {} };
 const p: any = { id: "proposal", draft_order_id: native.id, company_id: "company", origin: "merchant", revision: 1, stage: "negotiation", status: "published", published_snapshot: publicSnapshot(native), history: [] };
 const intent = { actor_id: "merchant", proposition_id: p.id, revision: 1, draft_version: native.version, attempt: "merchant-proposal-proposal-1", signature: commercialSignature(native) };
 native.metadata[merchantPlacementKey] = intent;
 const binding: any = { id: "binding", order_id: native.id, company_id: p.company_id, snapshot: {} };
 const engine: any = { negotiationFeatures: new Set(["sales-proposals"]), retrieveProposition: async () => p, listPropositions: async () => [p], listPropositionPlacementAttempts: async () => [], listPropositionAcceptances: async () => [], listQuoteMessages: async () => [], applyCommercialFact: async (input: any) => { assertCommercialWrite(p, input.update, input.expect, false); facts.push(input); Object.assign(p, input.update); return { proposition: p }; } };
 const orders = { listOrderChanges: async () => [], listOrders: async () => [native], updateOrders: async (update: any) => { calls.push("native conversion"); for (const row of Array.isArray(update) ? update : [update]) Object.assign(native, row); } };
 const modules: any = { b2b_proposition_financial_connection: fakePg(), b2b_proposition_management: engine, b2b_core: { retrieveCompany: async () => ({ id: "company", status: "active", currency_code: "eur" }), listOrderContexts: async () => [binding], updateOrderContexts: async (data: any) => Object.assign(binding, data) }, query: { graph: async () => ({ data: [native] }) }, order: orders };
 const scope: any = { hasRegistration: (key: string) => ["b2b_proposition_management", "order"].includes(key), resolve: (key: string) => { assert(key in modules, `Unexpected effect ${key}`); return modules[key]; } };
 const req: any = { scope, params: { id: p.id }, originalUrl: "/admin/b2b/sales-proposals/proposal/convert-to-order", method: "POST", body: { revision: 1, draft_version: 3 }, auth_context: { actor_type: "user", actor_id: "merchant" } };
 return { native, p, intent, scope, calls, facts, binding, req, res: { json: (body: any) => body } as any, orders };
}
test("merchant native placement guard permits exactly the protected published document", async () => {
 const f = fixture(); installDraftPaymentGuard(f.scope);
 await assert.rejects((f.orders.updateOrders as any)({ id: "draft", is_draft_order: false }), /placement gateway/i);
 await withPropositionLease(f.scope, f.p.id, () => withMerchantDraftPlacementInvocation(f.intent, "conversion", () => (f.orders.updateOrders as any)([{ id: "draft", is_draft_order: false }])));
 assert.equal(f.native.is_draft_order, false); assert.deepEqual(f.calls, ["native conversion"]);
 assert.deepEqual(f.native.payment_collections, []);
});
test("native converted merchant placement commits once with real user attribution and no Buyer/funds", async () => {
 const f = fixture(); f.native.is_draft_order = false;
 const result: any = await convertSalesProposal(f.req, f.res);
 assert.equal(result.order.id, "draft"); assert.equal(result.proposition.status, "confirmed");
 assert.equal(f.binding.placed_by_actor_type, "user"); assert.equal(f.binding.placed_by_actor_id, "merchant");
 assert.equal(f.p.confirmed_by, null); assert.equal(f.facts[0].actor.type, "user");
 assert.equal(f.facts[0].update.history[0].merchant_conversion, true);
 assert.deepEqual(result.order.payment_collections, []); assert.deepEqual(f.calls, []);
 await convertSalesProposal(f.req, f.res); assert.equal(f.facts.length, 1);
 f.req.auth_context.actor_id = "other";
 await assert.rejects(convertSalesProposal(f.req, f.res), /original merchant/i);
});
test("merchant endpoint refuses Store actor, private/stale/changed offers before native effects", async () => {
 for (const change of [
  (f: any) => { f.req.auth_context.actor_type = "customer"; },
  (f: any) => { delete f.native.metadata[merchantPlacementKey]; f.p.status = "draft"; },
  (f: any) => { f.req.body.revision = 2; },
  (f: any) => { f.req.body.draft_version = 4; },
  (f: any) => { f.native.items[0].quantity = 2; },
  (f: any) => { f.p.company_id = "other"; },
 ]) {
  const f = fixture(); change(f);
  await assert.rejects(convertSalesProposal(f.req, f.res)); assert.deepEqual(f.calls, []); assert.deepEqual(f.facts, []);
 }
});
test("direct workflow cannot turn private preparation into a merchant order", async () => {
 const f = fixture(); f.p.status = "draft";
 await assert.rejects(confirmMerchantProposition(f.scope, f.intent), /published sales proposal/i); assert.deepEqual(f.calls, []);
});


test("expired offers cannot begin a merchant conversion but a converted native intent finalizes and replays once", async () => {
  const pending = fixture(); pending.p.expires_at = new Date(Date.now() - 60_000).toISOString();
  await assert.rejects(convertSalesProposal(pending.req, pending.res), /expired/i);
  assert.deepEqual(pending.calls, []); assert.deepEqual(pending.facts, []);
  const converted = fixture(); converted.p.expires_at = pending.p.expires_at; converted.native.is_draft_order = false;
  await convertSalesProposal(converted.req, converted.res);
  assert.equal(converted.p.status, "confirmed"); assert.equal(converted.facts.length, 1);
  await convertSalesProposal(converted.req, converted.res); assert.equal(converted.facts.length, 1);
  assert.deepEqual(converted.native.payment_collections, []);
});

test("trusted native rollback can finish after expiry without admitting a new expired conversion", async () => {
  const f = fixture(); f.p.expires_at = new Date(Date.now() - 60_000).toISOString(); f.native.is_draft_order = false;
  installDraftPaymentGuard(f.scope);
  await withPropositionLease(f.scope, f.p.id, () => withMerchantDraftPlacementInvocation(f.intent, "rollback", () => (f.orders.updateOrders as any)([{ id: "draft", is_draft_order: true }])));
  assert.equal(f.native.is_draft_order, true);
  await assert.rejects(convertSalesProposal(f.req, f.res), /expired/i);
});
