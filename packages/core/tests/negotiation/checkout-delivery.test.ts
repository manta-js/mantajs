import assert from "node:assert/strict";
import test from "node:test";
import { selectCheckoutDelivery } from "../../src/negotiation/lib/checkout-delivery";
import { acceptProposition } from "../../src/negotiation/lib/commercial-acceptance";
import { readDraftOffer } from "../../src/negotiation/lib/draft-purchase";
import { assertCheckoutDelivery, checkoutDeliveryKey, merchandiseSignature } from "../../src/negotiation/lib/deferred-delivery";
import { draftSnapshotHash, negotiatedDraftSnapshot } from "../../src/negotiation/lib/draft-snapshot";
import { publicSnapshot } from "../../src/negotiation/lib/policy";
import { fakePg } from "./fake-pg";
function fixture() {
 const native: any = { id: "draft", version: 3, is_draft_order: true, status: "draft", customer_id: "contact", email: "contact@example.test", total: 100, currency_code: "eur", region_id: "region", sales_channel_id: "channel", items: [{ id: "item", title: "Product", quantity: 1, unit_price: 100, total: 100, requires_shipping: true }], shipping_methods: [], payment_collections: [], metadata: {} };
 const p: any = { id: "proposal", draft_order_id: native.id, company_id: "company", origin: "merchant", revision: 1, stage: "negotiation", status: "published", published_snapshot: { ...publicSnapshot(native), delivery_deferred: { version: 1, merchandise_hash: merchandiseSignature(native) } }, history: [] };
 let accepted: any, active = true;
 const modules: any = { b2b_proposition_financial_connection: fakePg(), customer: { retrieveCustomer: async () => ({ id: "buyer" }) }, b2b_proposition_management: { negotiationFeatures: new Set(["sales-proposals"]), retrieveProposition: async () => p, listPropositionPlacementAttempts: async () => [], listPropositionAcceptances: async () => accepted ? [accepted] : [], recordPropositionAcceptance: async (data: any) => { accepted = { id: "acceptance", ...data }; return accepted; } }, b2b_core: { retrieveCompany: async () => ({ id: "company", status: "active", currency_code: "eur" }), listBuyers: async () => active ? [{ id: "member", customer_id: "buyer", company_id: "company", active: true, role: "admin" }] : [], listOrderContexts: async () => [{ order_id: native.id, company_id: "company" }], listCompanyAddresses: async () => [] }, query: { graph: async () => ({ data: [native] }) }, order: { listOrderChanges: async () => [] } };
 const scope: any = { hasRegistration: () => false, resolve: (key: string) => { assert(key in modules, `Unexpected effect ${key}`); return modules[key]; } };
 const req: any = { scope, params: { company_id: "company", proposition_id: p.id }, originalUrl: "/store/b2b/companies/company/propositions/proposal/checkout-delivery", body: { revision: 1, draft_version: 3, shipping_address_id: "foreign_address" }, auth_context: { actor_type: "customer", actor_id: "buyer" } };
 function deliver() { native.shipping_methods = [{ id: "method", shipping_option_id: "option", amount: 10 }]; native.total = 110; native.version = 4; native.metadata[checkoutDeliveryKey] = { proposition_id: p.id, company_id: p.company_id, revision: p.revision, customer_id: "buyer", ready: true, snapshot_hash: draftSnapshotHash(negotiatedDraftSnapshot(native, p.company_id, p.id, p.revision)) }; }
 return { native, p, req, scope, deliver, res: { json: (body: any) => body, setHeader() {} } as any, accepted: () => accepted, revoke: () => { active = false; } };
}
test("deferred checkout accepts full native delivery and final total, preserving immutable published offer", async () => {
 const f = fixture(); const original = structuredClone(f.p.published_snapshot); f.deliver();
 const accepted = await acceptProposition(f.scope, { company_id: "company", proposition_id: "proposal", customer_id: "buyer", revision: 1, draft_version: 4 });
 assert.equal(accepted.snapshot.total, 110); assert.equal(accepted.snapshot.shipping_methods[0].amount, 10);
 assert.equal(accepted.snapshot_hash, draftSnapshotHash(negotiatedDraftSnapshot(f.native, "company", "proposal", 1)));
 assert.deepEqual(f.p.published_snapshot, original); await readDraftOffer(f.scope, "company", "buyer", "proposal", { advisory: true });
 f.native.total = 111; await assert.rejects(readDraftOffer(f.scope, "company", "buyer", "proposal", { advisory: true }), /delivery|changed/i);
});
test("delivery selection requires same Company Buyer, revision/version, owned address and strict fields", async () => {
 for (const change of [
  (f: any) => { f.req.auth_context.actor_type = "user"; },
  (f: any) => { f.req.params.company_id = "other"; },
  (f: any) => { f.req.body.revision = 2; },
  (f: any) => { f.req.body.draft_version = 99; },
  (f: any) => { f.req.body.custom_amount = 0; },
  (f: any) => { f.req.body.metadata = {}; },
  (f: any) => { f.req.body.shipping_option_ids = ["a", "a"]; },
  (f: any) => { f.req.body.shipping_option_ids = ["a"]; f.req.body.shipping_option_id = "b"; },
  (f: any) => { f.revoke(); },
  (_f: any) => {},
 ]) {
  const f = fixture(); change(f);
  await assert.rejects(selectCheckoutDelivery(f.req, f.res)); assert.equal(f.accepted(), undefined); assert.equal(f.native.total, 100);
 }
});
test("deferred offer cannot accept before delivery or without observed final native version", async () => {
 const f = fixture();
 await assert.rejects(acceptProposition(f.scope, { company_id: "company", proposition_id: "proposal", customer_id: "buyer", revision: 1, draft_version: 3 }), /delivery/i);
 f.deliver();
 await assert.rejects(acceptProposition(f.scope, { company_id: "company", proposition_id: "proposal", customer_id: "buyer", revision: 1 }), /draft_version/i);
 await assert.rejects(acceptProposition(f.scope, { company_id: "company", proposition_id: "proposal", customer_id: "buyer", revision: 1, draft_version: 3 }), /draft_version/i);
});
test("merchandise price/quantity tampering cannot hide behind selected delivery, and legacy remains full-strict", async () => {
 for (const field of ["quantity", "unit_price"]) { const f = fixture(); f.deliver(); f.native.items[0][field]++; assert.throws(() => assertCheckoutDelivery(f.p, f.native, "buyer"), /merchandise/i); }
 const f = fixture(); f.deliver(); delete f.p.published_snapshot.delivery_deferred;
 await assert.rejects(readDraftOffer(f.scope, "company", "buyer", "proposal", { advisory: true }), /changed/i);
 assert.equal(merchandiseSignature(f.native), merchandiseSignature(f.p.published_snapshot));
});
test("delivery mutation after immutable acceptance is refused before native writes", async () => {
 const f = fixture(); f.deliver(); await acceptProposition(f.scope, { company_id: "company", proposition_id: "proposal", customer_id: "buyer", revision: 1, draft_version: 4 });
 f.req.body.draft_version = 4;
 await assert.rejects(selectCheckoutDelivery(f.req, f.res), /immutable after commercial acceptance/i);
 assert.equal(f.native.total, 110);
});


test("deferred merchandise fingerprint retains exact native raw prices beyond display rounding", () => {
 const f = fixture();
 f.native.items[0].raw_unit_price = { value: "100.00000000000000000001", precision: 30 };
 f.p.published_snapshot.delivery_deferred.merchandise_hash = merchandiseSignature(f.native);
 f.deliver();
 assert.doesNotThrow(() => assertCheckoutDelivery(f.p, f.native, "buyer"));
 f.native.items[0].raw_unit_price = { value: "100.00000000000000000002", precision: 30 };
 assert.throws(() => assertCheckoutDelivery(f.p, f.native, "buyer"), /merchandise/i);
});
