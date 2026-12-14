import assert from "node:assert/strict";
import test from "node:test";
import * as salesAPI from "../../src/negotiation/lib/api";
import * as quoteAPI from "../../src/negotiation/lib/quote-api";
import { publicSnapshot } from "../../src/negotiation/lib/policy";
import { fakePg } from "./fake-pg";
import { withPropositionLease } from "../../src/negotiation/lib/lease";
/** Public Buyer acceptance: dedicated /accept endpoints, root-approved contract.
 * The original confirm-route RED is preserved separately in the Factory lot. */
function fixture(origin: "customer" | "merchant") {
 const native: any = { id: "order_real_native_draft", status: "draft", is_draft_order: true, customer_id: "historical_creator", currency_code: "eur", total: 250, items: [{ id: "line", title: "Glove", quantity: 2, unit_price: 125 }], shipping_methods: [], payment_collections: [] };
 const proposition: any = { id: "offer", company_id: "company", draft_order_id: native.id, origin, status: "published", stage: "negotiation", revision: 3, expires_at: new Date(Date.now() + 3600000).toISOString(), published_snapshot: publicSnapshot(native), history: [] };
 const effects: string[] = []; const acceptances: any[] = [];
 const buyer = { id: "buyer_employee", company_id: "company", customer_id: "employee", role: "employee", active: true };
 const modules: Record<string, any> = {
  __pg_connection__: fakePg(), b2b_proposition_financial_connection: fakePg(), locking: { execute: async (_key: string, callback: () => Promise<unknown>) => callback() },
  customer: { retrieveCustomer: async (id: string) => ({ id }) },
  b2b_core: { retrieveCompany: async () => ({ id: "company", status: "active", currency_code: "eur" }), listBuyers: async () => [buyer], listOrderContexts: async () => [{ id: "context", order_id: native.id, company_id: "company" }] },
  b2b_proposition_management: { negotiationFeatures: new Set(["quotation", "sales-proposals"]), retrieveProposition: async () => proposition, listPropositions: async () => [proposition], listQuoteMessages: async () => [], listPropositionAcceptances: async () => acceptances, listPropositionPlacementAttempts: async () => [], recordPropositionAcceptance: async (input: any) => { if (!acceptances.length) acceptances.push({ id: "accepted", ...structuredClone(input), accepted_at: "2026-12-13T04:00:00Z" }); return acceptances[0]; } },
  order: { listOrderChanges: async () => [], updateOrders: async () => { effects.push("order-conversion"); throw new Error("Commercial acceptance must not convert an Order"); } },
  payment: { createPaymentSession: async () => { effects.push("PSP"); throw new Error("Commercial acceptance must not initiate PSP"); } },
  query: { graph: async ({ entity }: { entity: string }) => { assert.equal(entity, "order", "A native Draft must never be represented as Cart"); return { data: [native] }; } },
 };
 const req: any = { method: "POST", originalUrl: `/store/b2b/companies/company/${origin === "customer" ? "quotes" : "propositions"}/offer/accept`, params: { company_id: "company", ...(origin === "customer" ? { quote_id: "offer" } : { proposition_id: "offer" }) }, auth_context: { actor_id: "employee", actor_type: "customer" }, body: { revision: 3 }, scope: { hasRegistration: () => false, resolve: (key: string) => { assert.ok(modules[key], `Unexpected boundary ${key}`); return modules[key]; } } };
 let response: any; const res: any = { json: (body: any) => { response = body; return res; } };
 return { req, res, native, proposition, buyer, acceptances, effects, response: () => response };
}
for (const [origin, handler] of [["merchant", salesAPI.accept], ["customer", quoteAPI.accept]] as const) test(`Employee can accept the ${origin} published offer commercially without Order placement`, async () => {
 const f = fixture(origin); assert.equal(typeof handler, "function", "The dedicated public Buyer acceptance handler must exist"); await handler(f.req, f.res); const response = f.response();
 assert.ok(response?.acceptance, "Public Buyer API must record and expose commercial acceptance before placement permission"); assert.equal(response.order, null); assert.equal(f.native.is_draft_order, true); assert.equal(f.proposition.order_id ?? null, null); assert.notEqual(f.proposition.status, "confirmed"); assert.deepEqual(f.effects, []);
 assert.equal(response.acceptance.company_id, "company"); assert.equal(response.acceptance.accepted_by_customer_id, "employee"); assert.equal(response.acceptance.revision, 3); assert.ok(response.acceptance.snapshot);
});

for (const kind of ["revision", "expired", "revoked", "cross-company", "native-drift", "not-draft"]) test(`commercial acceptance refuses ${kind} without native financial effects`, async () => {
 const f = fixture("merchant");
 if (kind === "revision") f.req.body.revision = 2;
 if (kind === "expired") f.proposition.expires_at = "2020-01-01T00:00:00Z";
 if (kind === "revoked") f.buyer.active = false;
 if (kind === "cross-company") f.req.params.company_id = "other_company";
 if (kind === "native-drift") f.native.items[0].unit_price = 126;
 if (kind === "not-draft") f.native.is_draft_order = false;
 await assert.rejects(salesAPI.accept(f.req, f.res)); assert.equal(f.acceptances.length, 0); assert.deepEqual(f.effects, []);
});
test("commercial acceptance replay keeps its original actor, date and immutable commercial snapshot", async () => {
 const f = fixture("merchant"); await salesAPI.accept(f.req, f.res); const first = structuredClone(f.response().acceptance);
 await salesAPI.accept(f.req, f.res); assert.deepEqual(f.response().acceptance, first); assert.equal(f.acceptances.length, 1); assert.equal(f.proposition.status, "published"); assert.equal(f.native.is_draft_order, true); assert.deepEqual(f.effects, []);
});
test("an accepted offer remains readable while a financial operation is in progress", async () => {
 const f = fixture("merchant"); await salesAPI.accept(f.req, f.res);
 const accepted = structuredClone(f.response().acceptance);
 let entered!: () => void, finish!: () => void;
 const ready = new Promise<void>(resolve => { entered = resolve; });
 const pending = new Promise<void>(resolve => { finish = resolve; });
 const operation = withPropositionLease(f.req.scope, f.proposition.id, async () => { entered(); await pending; });
 await ready;
 try {
  await salesAPI.storeDetail({ ...f.req, method: "GET" }, f.res);
  assert.equal(f.response().proposition.commercial_acceptance.id, accepted.id);
  assert.equal(f.response().proposition.placement.state, "none");
  assert.equal(f.native.is_draft_order, true);
  assert.deepEqual(f.effects, []);
  // Reading must not release or bypass the financial operation's exclusion.
  await assert.rejects(salesAPI.accept(f.req, f.res), { code: "proposition_busy" });
  assert.equal(f.acceptances.length, 1);
 } finally { finish(); await operation; }
 await salesAPI.storeDetail({ ...f.req, method: "GET" }, f.res);
 assert.equal(f.response().proposition.commercial_acceptance.id, accepted.id);
});
test("accepted financial snapshot retains the gross exact amount after native financing credits", async () => {
 const { readNegotiatedDraftPurchase } = await import("../../src/negotiation/lib/draft-purchase.js");
 const f = fixture("merchant"); f.native.raw_total = { value: "250.12345678901234567890", precision: 20 }; f.native.total = 250.12345678901235; f.proposition.published_snapshot = publicSnapshot(f.native);
 await salesAPI.accept(f.req, f.res);
 f.native.raw_total = { value: "150.12345678901234567890", precision: 20 }; f.native.total = 150.12345678901235; f.native.raw_credit_line_total = { value: "100", precision: 20 }; f.native.credit_line_total = 100;
 const checked = await readNegotiatedDraftPurchase(f.req.scope, { company_id: "company", customer_id: "employee", draft_order_id: f.native.id });
 assert.equal(checked.acceptance_id, f.acceptances[0].id); assert.equal(f.acceptances[0].financial_snapshot.amount, "250.1234567890123456789");
 f.native.raw_total = { value: "150.12345678901234567891", precision: 20 };
 await assert.rejects(readNegotiatedDraftPurchase(f.req.scope, { company_id: "company", customer_id: "employee", draft_order_id: f.native.id }), /changed/);
});
