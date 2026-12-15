import assert from "node:assert/strict";
import test from "node:test";
import { propositionGuard } from "../../src/negotiation/lib/guard";
import { installDraftPaymentGuard } from "../../src/negotiation/lib/draft-payment-guard";
function fixture(installed = true, company = true) {
 const calls: string[] = [];
 const orders = { listOrders: async () => [{ id: "draft", is_draft_order: true }], updateOrders: async () => { calls.push("converted"); } };
 const modules: any = { b2b_proposition_management: { negotiationFeatures: new Set(installed ? ["sales-proposals"] : []), listPropositions: async () => [], listCartTransfers: async () => [] }, b2b_core: { listOrderContexts: async () => company ? [{ order_id: "draft", company_id: "company" }] : [] }, order: orders, query: { graph: async () => ({ data: [{ id: "draft", is_draft_order: true }] }) } };
 const scope: any = { hasRegistration: (key: string) => key in modules, resolve: (key: string) => { assert(key in modules, key); return modules[key]; } };
 return { calls, orders, scope };
}
for (const prefix of ["/admin/draft-orders", "/admin/b2b/draft-orders"]) test(`private Company draft cannot convert through ${prefix}`, async () => {
 const f = fixture();
 await assert.rejects(propositionGuard({ originalUrl: `${prefix}/draft/convert-to-order`, params: { id: "draft" }, method: "POST", body: {}, scope: f.scope } as any, {} as any, () => { f.calls.push("route"); }), /sales proposal/i);
 assert.deepEqual(f.calls, []);
});
test("direct native workflow cannot flip a private Company draft", async () => {
 const f = fixture(); installDraftPaymentGuard(f.scope);
 await assert.rejects((f.orders.updateOrders as any)({ id: "draft", is_draft_order: false }), /sales proposal/i);
 assert.deepEqual(f.calls, []);
});
for (const [installed, company] of [[false, true], [true, false]]) test(`native conversion preserved installed=${installed}, Company=${company}`, async () => {
 const f = fixture(installed, company); installDraftPaymentGuard(f.scope);
 await (f.orders.updateOrders as any)({ id: "draft", is_draft_order: false }); assert.deepEqual(f.calls, ["converted"]);
});
