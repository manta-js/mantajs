import assert from "node:assert/strict";
import test from "node:test";
import * as salesAPI from "../../src/negotiation/lib/api";
import * as quoteAPI from "../../src/negotiation/lib/quote-api";
import { publicSnapshot } from "../../src/negotiation/lib/policy";
import { fakePg } from "./fake-pg";
/** Public Buyer acceptance: dedicated /accept endpoints, root-approved contract.
 * The original confirm-route RED is preserved separately in the Factory lot. */
function fixture(origin: "customer" | "merchant") {
 const native: any = { id: "order_real_native_draft", status: "draft", is_draft_order: true, customer_id: "historical_creator", currency_code: "eur", total: 250, items: [{ id: "line", title: "Glove", quantity: 2, unit_price: 125 }], shipping_methods: [], payment_collections: [] };
 const proposition: any = { id: "offer", company_id: "company", draft_order_id: native.id, origin, status: "published", stage: "negotiation", revision: 3, expires_at: new Date(Date.now() + 3600000).toISOString(), published_snapshot: publicSnapshot(native), history: [] };
 const effects: string[] = [];
 const modules: Record<string, any> = {
  __pg_connection__: fakePg(), locking: { execute: async (_key: string, callback: () => Promise<unknown>) => callback() },
  customer: { retrieveCustomer: async (id: string) => ({ id }) },
  b2b_core: { retrieveCompany: async () => ({ id: "company", status: "active", currency_code: "eur" }), listBuyers: async () => [{ id: "buyer_employee", company_id: "company", customer_id: "employee", role: "employee", active: true }], listOrderContexts: async () => [{ id: "context", order_id: native.id, company_id: "company" }] },
  b2b_proposition_management: { negotiationFeatures: new Set(["quotation", "sales-proposals"]), retrieveProposition: async () => proposition, listQuoteMessages: async () => [] },
  order: { listOrderChanges: async () => [], updateOrders: async () => { effects.push("order-conversion"); throw new Error("Commercial acceptance must not convert an Order"); } },
  payment: { createPaymentSession: async () => { effects.push("PSP"); throw new Error("Commercial acceptance must not initiate PSP"); } },
  query: { graph: async ({ entity }: { entity: string }) => { assert.equal(entity, "order", "A native Draft must never be represented as Cart"); return { data: [native] }; } },
 };
 const req: any = { method: "POST", originalUrl: `/store/b2b/companies/company/${origin === "customer" ? "quotes" : "propositions"}/offer/accept`, params: { company_id: "company", ...(origin === "customer" ? { quote_id: "offer" } : { proposition_id: "offer" }) }, auth_context: { actor_id: "employee", actor_type: "customer" }, body: { revision: 3 }, scope: { hasRegistration: () => false, resolve: (key: string) => { assert.ok(modules[key], `Unexpected boundary ${key}`); return modules[key]; } } };
 let response: any; const res: any = { json: (body: any) => { response = body; return res; } };
 return { req, res, native, proposition, effects, response: () => response };
}
for (const [origin, handler] of [["merchant", salesAPI.accept], ["customer", quoteAPI.accept]] as const) test(`Employee can accept the ${origin} published offer commercially without Order placement`, async () => {
 const f = fixture(origin); assert.equal(typeof handler, "function", "The dedicated public Buyer acceptance handler must exist"); await handler(f.req, f.res); const response = f.response();
 assert.ok(response?.acceptance, "Public Buyer API must record and expose commercial acceptance before placement permission"); assert.equal(response.order, null); assert.equal(f.native.is_draft_order, true); assert.equal(f.proposition.order_id ?? null, null); assert.notEqual(f.proposition.status, "confirmed"); assert.deepEqual(f.effects, []);
 assert.equal(response.acceptance.company_id, "company"); assert.equal(response.acceptance.accepted_by_customer_id, "employee"); assert.equal(response.acceptance.revision, 3); assert.ok(response.acceptance.snapshot);
});
