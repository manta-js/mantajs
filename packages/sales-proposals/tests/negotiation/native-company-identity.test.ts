import assert from "node:assert/strict";
import test from "node:test";
import { nativeNegotiationHandlers, nativeNegotiationOperation } from "../../src/negotiation/lib/native-api";
for (const origin of ["merchant", "customer"]) {
  test(`${origin} native Draft read exposes canonical Company context without another Company lookup`, async t => {
    const previous = nativeNegotiationHandlers.orders.GET;
    nativeNegotiationHandlers.orders.GET = async (_req: any, res: any) => res.json({ order: { id: "draft_A", email: "contact@example.test" } });
    t.after(() => { nativeNegotiationHandlers.orders.GET = previous; });
    let companyReads = 0;
    const binding = { company_id: "company_A", snapshot: { company: { name: "At purchase" } } };
    const scope = {
      resolve(key: string) {
        if (key === "b2b_proposition_management") return {
          negotiationFeatures: new Set(["sales-proposals", "quotation"]),
          retrieveProposition: async () => ({ id: "proposal_A", origin, company_id: "company_A", draft_order_id: "draft_A", revision: 1 }),
        };
        if (key === "b2b_core") return {
          listOrderContexts: async () => [binding],
          retrieveCompany: async (id: string) => { companyReads++; assert.equal(id,"company_A"); return { id, name: "Live name", metadata: { unrelated: "private Company data" } }; },
        };
        if (key === "query") return { graph: async () => ({ data: [{ id: "draft_A", is_draft_order: true }] }) };
        throw Error("Unexpected native read boundary " + key);
      },
    };
    const req = { scope, method: "GET", query: {}, auth_context: { actor_type: "user", actor_id: "merchant_A" }, params: { negotiation_id: "proposal_A", id: "draft_A" } } as any;
    const result = await nativeNegotiationOperation("orders")(req, { setHeader() {}, json(value: any) { return value; } } as any);
    assert.equal(result.order.company_id, "company_A");
    assert.deepEqual(result.order.b2b_context, binding);
    assert.deepEqual(result.order.company, { id: "company_A", name: "At purchase" });
    assert.ok(!Object.hasOwn(result.order.company, "metadata"));
    assert.equal(companyReads, 1);
  });
}
