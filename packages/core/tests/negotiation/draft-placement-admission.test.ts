import assert from "node:assert/strict";
import test from "node:test";
import { confirmProposition } from "../../src/negotiation/workflows/confirm";
import { fakePg } from "./fake-pg";
import { publicSnapshot, commercialSignature } from "../../src/negotiation/lib/policy";
import { negotiatedDraftSnapshot, draftSnapshotHash } from "../../src/negotiation/lib/draft-snapshot";
function fixture(stop: "validate" | "prepare") {
 const sentinel = new Error(`expected ${stop} Draft admission`); const calls: string[] = []; const effects: string[] = [];
 const native: any = { id: "order_native_draft", status: "draft", is_draft_order: true, customer_id: "old_creator", currency_code: "eur", raw_total: { value: "250.12345678901234567890", precision: 20 }, total: 250.12345678901235, items: [{ id: "item", title: "Glove", quantity: 1, unit_price: 250.12345678901235, raw_unit_price: { value: "250.12345678901234567890", precision: 20 }, requires_shipping: false }], shipping_methods: [], payment_collections: [] };
 const p: any = { id: "offer", company_id: "company", draft_order_id: native.id, status: "published", origin: "merchant", revision: 3, published_snapshot: publicSnapshot(native) };
 const snapshot = negotiatedDraftSnapshot(native, "company", p.id, p.revision); const acceptance = { id: "acceptance", proposition_id: p.id, company_id: "company", draft_order_id: native.id, revision: 3, accepted_by_customer_id: "employee", commercial_signature: commercialSignature(native), snapshot_hash: draftSnapshotHash(snapshot) };
 const check = (input: any) => { assert.equal(input.operation, "draft.complete"); assert.deepEqual(input.resource_reference, { type: "draft_order", id: native.id }); assert.equal(input.cart_id, null); assert.equal(input.customer_id, "employee"); assert.equal(input.acceptance_id, acceptance.id); assert.ok(input.idempotency_key.startsWith("manta-draft-placement:")); };
 const provider = { id: "qa.draft-policy", validateDraftPlacement: async (input: any) => { check(input); calls.push("validate"); if (stop === "validate") throw sentinel; }, prepareDraftPlacement: async (input: any) => { check(input); calls.push("prepare"); throw sentinel; }, completeDraftPlacement: async () => { calls.push("complete"); }, compensateDraftPlacement: async () => { calls.push("compensate"); } };
 let attempt: any;
 const engine: any = { negotiationFeatures: new Set(["sales-proposals"]), retrieveProposition: async () => p, listPropositions: async () => [p], listPropositionAcceptances: async () => [acceptance], listPropositionPlacementAttempts: async () => attempt ? [attempt] : [], retrievePropositionPlacementAttempt: async () => attempt, createPropositionPlacementAttempts: async (input: any) => { attempt = { id: "server_attempt", state: "preparing", receipts: {}, version: 1, ...input }; return attempt; }, advancePropositionPlacementAttempt: async (input: any) => { Object.assign(attempt, input.data, { version: attempt.version + 1 }); return attempt; } };
 const modules: Record<string, any> = { __pg_connection__: fakePg(), b2b_proposition_financial_connection: fakePg(), b2b_proposition_management: engine, customer: { retrieveCustomer: async (id: string) => ({ id }) }, b2b_core: { retrieveCompany: async () => ({ id: "company", status: "active", currency_code: "eur" }), listBuyers: async () => [{ id: "buyer", company_id: "company", customer_id: "employee", active: true, role: "employee" }], listOrderContexts: async () => [{ id: "context", order_id: native.id, company_id: "company" }], extensions: { list: () => [provider] } }, order: { listOrderChanges: async () => [], updateOrders: async () => { effects.push("conversion"); throw Error("converted before admission"); } }, payment: { createPaymentSession: async () => { effects.push("PSP"); throw Error("PSP before admission"); } }, query: { graph: async ({ entity }: any) => { assert.equal(entity, "order", "A Draft must not be reloaded as a fabricated Cart"); return { data: [native] }; } } };
 const scope: any = { hasRegistration: () => false, resolve: (key: string) => { assert.ok(modules[key], `Unexpected boundary ${key}`); return modules[key]; } };
 return { scope, p, native, sentinel, calls, effects };
}
for (const stage of ["validate", "prepare"] as const) test(`Employee real Draft reaches ${stage} authorization before native conversion or PSP`, async () => {
 const f = fixture(stage);
 await assert.rejects(confirmProposition(f.scope, { proposition_id: f.p.id, order_id: f.native.id, customer_id: "employee", revision: 3, attempt: "legacy-confirm-input", signature: commercialSignature(f.native), prepared: null, payments: [] }), error => error === f.sentinel);
 assert.deepEqual(f.calls, stage === "validate" ? ["validate"] : ["validate", "prepare"]); assert.deepEqual(f.effects, []); assert.equal(f.native.is_draft_order, true);
});

test("Member prepares the accepted Draft without approval or reservation when Approvals is absent", async () => {
 const f = fixture("validate");
 f.scope.resolve("b2b_core").extensions.list = () => [];
 const { prepareNegotiatedDraftPlacement } = await import("../../src/negotiation/lib/draft-placement.js");
 const { withPropositionLease } = await import("../../src/negotiation/lib/lease.js");
 const attempt = await withPropositionLease(f.scope, f.p.id, () => prepareNegotiatedDraftPlacement(f.scope, { company_id: "company", customer_id: "employee", draft_order_id: f.native.id }));
 assert.equal(attempt.state, "prepared");
 assert.deepEqual(attempt.approval_provider_ids, {version:1,ids:[]});
 assert.deepEqual(attempt.receipts, {});
 assert.deepEqual(f.effects, []);
});

test("Admin does not acquire an approval receipt obligation when Approvals is installed", async () => {
 const f = fixture("validate"); const core = f.scope.resolve("b2b_core");
 core.listBuyers = async () => [{id:"buyer",company_id:"company",customer_id:"employee",active:true,role:"admin"}];
 const provider = core.extensions.list()[0];
 provider.placementApproval = true; provider.validateDraftPlacement = async () => {}; provider.prepareDraftPlacement = async () => undefined;
 const { prepareNegotiatedDraftPlacement } = await import("../../src/negotiation/lib/draft-placement.js");
 const { withPropositionLease } = await import("../../src/negotiation/lib/lease.js");
 const attempt = await withPropositionLease(f.scope, f.p.id, () => prepareNegotiatedDraftPlacement(f.scope, {company_id:"company",customer_id:"employee",draft_order_id:f.native.id}));
 assert.equal(attempt.state,"prepared"); assert.deepEqual(attempt.approval_provider_ids,{version:1,ids:[]});
});

test("Member approval policy must return its own receipt even if another provider reserves", async () => {
 const f = fixture("validate"); const core = f.scope.resolve("b2b_core"); const provider = core.extensions.list()[0];
 provider.placementApproval = true; provider.validateDraftPlacement = async () => {}; provider.prepareDraftPlacement = async () => undefined;
 core.extensions.list = () => [{...provider,id:"rules",placementApproval:undefined,prepareDraftPlacement:async()=>({rule:"checked"})},provider];
 const { prepareNegotiatedDraftPlacement } = await import("../../src/negotiation/lib/draft-placement.js");
 const { withPropositionLease } = await import("../../src/negotiation/lib/lease.js");
 await assert.rejects(withPropositionLease(f.scope,f.p.id,()=>prepareNegotiatedDraftPlacement(f.scope,{company_id:"company",customer_id:"employee",draft_order_id:f.native.id})),/initial approval reservation receipts/);
 assert.deepEqual(f.effects,[]);
});
test("removing the initial approval provider reconciles the original attempt and preserves its receipt", async () => {
 const f = fixture("validate"); const core = f.scope.resolve("b2b_core"); const provider = core.extensions.list()[0];
 provider.placementApproval = true; provider.validateDraftPlacement = async () => {}; provider.prepareDraftPlacement = async () => ({hold:"original"});
 const { prepareNegotiatedDraftPlacement, verifyDraftAttempt } = await import("../../src/negotiation/lib/draft-placement.js");
 const { withPropositionLease } = await import("../../src/negotiation/lib/lease.js");
 await withPropositionLease(f.scope,f.p.id,async()=>{
  const attempt = await prepareNegotiatedDraftPlacement(f.scope,{company_id:"company",customer_id:"employee",draft_order_id:f.native.id});
  core.extensions.list = () => [];
  await assert.rejects(verifyDraftAttempt(f.scope,attempt),/approval policy is missing/);
  assert.equal(attempt.state,"reconciliation_required"); assert.deepEqual(attempt.receipts,{[provider.id]:{hold:"original"}});
 });
 assert.deepEqual(f.effects,[]);
});

test("an interrupted preparing attempt stays resumable with its initial approval provider", async () => {
 const f = fixture("validate"); const core = f.scope.resolve("b2b_core"); const engine = f.scope.resolve("b2b_proposition_management");
 const { draftAuthorityHash, readDraftPlacementAuthorization } = await import("../../src/negotiation/lib/draft-placement.js");
 const buyer = (await core.listBuyers())[0]; const snapshot = negotiatedDraftSnapshot(f.native,"company",f.p.id,f.p.revision);
 await engine.createPropositionPlacementAttempts({company_id:"company",customer_id:"employee",draft_order_id:f.native.id,proposition_id:f.p.id,revision:f.p.revision,acceptance_id:"acceptance",authority_hash:draftAuthorityHash("company","employee",buyer),snapshot_hash:draftSnapshotHash(snapshot),role:"employee",approval_provider_ids:{version:1,ids:["qa.draft-policy"]},receipts:{},state:"preparing"});
 const result = await readDraftPlacementAuthorization(f.scope,{company_id:"company",customer_id:"employee",draft_order_id:f.native.id});
 assert.equal(result.resume_available,true);
});
