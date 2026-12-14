import assert from "node:assert/strict";
import test from "node:test";
import * as salesAPI from "../../core/src/negotiation/lib/api";
import { publicSnapshot } from "../../core/src/negotiation/lib/policy";
import { fakePg } from "../../core/tests/negotiation/fake-pg";
import { GET } from "../src/api/store/b2b/companies/[company_id]/draft-orders/[draft_order_id]/approval/route";
import { withApprovalResourceLocks } from "../src/api/helpers";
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
function advisoryFixture() {
 const f = fixture("merchant");
 const resolve = f.req.scope.resolve;
 let pause: (() => Promise<void>) | undefined;
 let writes = 0;
 const approval = {
  listApprovals: async () => [],
  monthlyAutonomy: async () => { if (pause) await pause(); return { period: "2026-12", limit: "0", committed: "0", reserved: "0", remaining: "0" }; },
  canPlace: async () => false,
 };
 f.native.raw_total = { value: "250", precision: 20 };
 f.native.raw_credit_line_total = { value: "0", precision: 20 };
 f.req.scope.resolve = (key: string) => {
  if (key === "approval") return new Proxy(approval, { get(target, name) { if (name in target) return target[name as keyof typeof target]; writes++; throw Error("Unexpected approval mutation " + String(name)); } });
  return resolve(key);
 };
 const req = { ...f.req, method: "GET", params: { company_id: "company", draft_order_id: f.native.id } };
 return { ...f, reqApproval: req, pause: (value: () => Promise<void>) => { pause = value; }, writes: () => writes };
}
test("an in-flight Draft approval GET cannot block immediate commercial acceptance replay", async () => {
 const f = advisoryFixture();
 await salesAPI.accept(f.req, f.res); const first = structuredClone(f.response().acceptance);
 let entered!: () => void, finish!: () => void;
 const ready = new Promise<void>(resolve => { entered = resolve; });
 const gate = new Promise<void>(resolve => { finish = resolve; });
 f.pause(async () => { entered(); await gate; });
 let projection: any;
 const reading = GET(f.reqApproval, { json: (body: any) => { projection = body; } } as any);
 await ready;
 try {
  await salesAPI.accept(f.req, f.res);
  assert.deepEqual(f.response().acceptance, first);
  assert.equal(f.acceptances.length, 1);
  assert.equal(f.native.is_draft_order, true);
  assert.deepEqual(f.effects, []);
 } finally { finish(); await reading; }
 assert.equal(projection.acceptance_id, first.id);
 assert.equal(projection.can_place, false);
 assert.equal(f.writes(), 0);
});
test("Draft advisory GET remains readable during an exclusive mutation without releasing its lease", async () => {
 const f = advisoryFixture(); await salesAPI.accept(f.req, f.res);
 let entered!: () => void, finish!: () => void;
 const ready = new Promise<void>(resolve => { entered = resolve; });
 const gate = new Promise<void>(resolve => { finish = resolve; });
 const mutating = withApprovalResourceLocks(f.req.scope, { type: "draft_order", id: f.native.id }, f.proposition.id, async () => { entered(); await gate; });
 await ready;
 try {
  let response: any;
  await GET(f.reqApproval, { json: (body: any) => { response = body; } } as any);
  assert.equal(response.acceptance_id, f.acceptances[0].id);
  let secondRan = false;
  await assert.rejects(withApprovalResourceLocks(f.req.scope, { type: "draft_order", id: f.native.id }, f.proposition.id, async () => { secondRan = true; }), { code: "proposition_busy" });
  assert.equal(secondRan, false);
  await assert.rejects(salesAPI.accept(f.req, f.res), { code: "proposition_busy" });
  assert.equal(f.writes(), 0);
 } finally { finish(); await mutating; }
 await salesAPI.accept(f.req, f.res);
 assert.equal(f.acceptances.length, 1);
});

for (const failure of ["pending-edit", "revoked-buyer", "native-drift"] as const) test(`advisory Draft approval retains ${failure} refusal without financial effects`, async () => {
 const f = advisoryFixture(); await salesAPI.accept(f.req, f.res);
 if (failure === "pending-edit") {
  const resolve = f.req.scope.resolve;
  f.req.scope.resolve = (key: string) => key === "order" ? { ...resolve(key), listOrderChanges: async () => [{ id: "pending" }] } : resolve(key);
 }
 if (failure === "revoked-buyer") f.buyer.active = false;
 if (failure === "native-drift") f.native.items[0].unit_price = 126;
 let projection: any;
 const reading = GET(f.reqApproval, { json: (body: any) => { projection = body; } } as any);
 if (failure === "pending-edit") await assert.rejects(reading, { code: "draft_edit_pending" });
 else await assert.rejects(reading);
 assert.equal(projection, undefined, "Refused state must not be projected");
 assert.equal(f.writes(), 0);
 assert.equal(f.acceptances.length, 1);
 assert.equal(f.native.is_draft_order, true);
 assert.deepEqual(f.effects, []);
});
