import assert from "node:assert/strict";
import test from "node:test";
import { purchaseRulesExtension } from "../src/extensions";
import { publicSnapshot, commercialSignature } from "@mantajs/core/negotiation/lib/policy";
import { negotiatedDraftSnapshot, draftSnapshotHash } from "@mantajs/core/negotiation/lib/draft-snapshot";
function fixture() {
 const native: any = { id: "order_draft", is_draft_order: true, status: "draft", customer_id: "buyer", currency_code: "eur", total: 80, raw_total: { value: "80", precision: 20 }, item_total: 96, item_tax_total: 16, raw_item_total: { value: "96", precision: 20 }, raw_item_tax_total: { value: "16", precision: 20 }, items: [{ id: "line", variant_id: "variant_a", quantity: 4, raw_quantity: { value: "4", precision: 20 }, unit_price: 20 }], shipping_methods: [] };
 const p: any = { id: "offer", company_id: "company", draft_order_id: native.id, status: "published", origin: "merchant", revision: 1, published_snapshot: publicSnapshot(native) };
 const state = { enabled: true, groups: ["group_a"], reads: [] as string[], policies: [] as any[], rules: [{ rule_key: "lot", name: "Lot", kind: "quantity", product_id: "product", variant_id: "variant_a", currency_code: null, audience: "all_b2b", audience_ids: { ids: [] }, value: "2", version: 1 }] as any[] };
 const acceptance = () => ({ id: "accepted", proposition_id: p.id, company_id: "company", draft_order_id: native.id, revision: 1, commercial_signature: commercialSignature(native), snapshot_hash: draftSnapshotHash(negotiatedDraftSnapshot(native, "company", p.id, 1)) });
 const modules: Record<string, any> = {
  b2b_proposition_financial_connection: { transaction: (job: any) => job({ raw: async () => ({ rows: [{ acquired: true }] }) }) },
  b2b_proposition_management: { negotiationFeatures: new Set(["sales-proposals"]), listPropositions: async () => [p], retrieveProposition: async () => p, listPropositionAcceptances: async () => [acceptance()] },
  b2b_core: { retrieveCompany: async () => ({ id: "company", status: "active", currency_code: "eur" }), listBuyers: async () => [{ id: "membership", company_id: "company", customer_id: "buyer", active: true, role: "employee" }], listOrderContexts: async () => [{ order_id: native.id, company_id: "company" }], getCompanyGroupIds: async () => state.groups },
  customer: { retrieveCustomer: async () => ({ id: "buyer" }) }, order: { listOrderChanges: async () => [] },
  purchase_rules: { listPurchaseRulesSettings: async () => [{ enabled: state.enabled }], listCurrentRules: async () => state.rules, listPurchaseMinimumVersions: async ({ policy_key }: any) => { state.reads.push(policy_key); assert(!policy_key.startsWith("cart:"), "Draft must never load a Cart exception"); return state.policies.filter(row => row.policy_key === policy_key); } },
  query: { graph: async ({ entity, filters }: any) => { state.reads.push(entity); if (entity === "order") return { data: [native] }; if (entity === "product_variant") return { data: (Array.isArray(filters.id) ? filters.id : [filters.id]).map((id: string) => ({ id, product_id: "product" })) }; throw new Error(`Not a Cart: unexpected ${entity}`); } },
 };
 const scope: any = { hasRegistration: () => false, resolve: (key: string) => { assert(key in modules, key); return modules[key]; } };
 const input: any = { schema_version: 1, operation: "draft.complete", resource_reference: { type: "draft_order", id: native.id }, cart_id: null, company_id: "company", customer_id: "buyer", actor: { type: "customer", id: "buyer" }, proposition_id: p.id, resource_revision: 1, acceptance_id: "accepted", idempotency_key: "manta-draft-placement:server" };
 const refresh = () => { p.published_snapshot = publicSnapshot(native); };
 const extension: any = purchaseRulesExtension();
 return { native, state, scope, input, extension, refresh };
}
test("Purchase Rules declares the four typed Draft hooks and returns no authorization receipt", async () => {
 const f = fixture(); for (const hook of ["validateDraftPlacement", "prepareDraftPlacement", "completeDraftPlacement", "compensateDraftPlacement"]) assert.equal(typeof f.extension[hook], "function", hook);
 assert.equal(await f.extension.prepareDraftPlacement(f.input, { container: f.scope }), undefined);
});
test("Draft quantity uses native raw quantity and enforces the variant lot before placement", async () => {
 const f = fixture(); f.native.items[0].raw_quantity.value = "3"; f.refresh();
 await assert.rejects(() => f.extension.validateDraftPlacement(f.input, { container: f.scope }), /multiple of 2/);
});
test("quantities from different Draft variants never combine into one lot", async () => {
 const f = fixture(); f.native.items = [{ ...f.native.items[0], quantity: 1, raw_quantity: { value: "1", precision: 20 } }, { ...f.native.items[0], id: "line_b", variant_id: "variant_b", quantity: 1, raw_quantity: { value: "1", precision: 20 } }]; f.refresh();
 await assert.rejects(() => f.extension.validateDraftPlacement(f.input, { container: f.scope }), /multiple/);
});
test("Draft minimum uses raw merchandise excluding tax and never inherits a Cart waiver", async () => {
 const f = fixture(); f.state.policies.push({ policy_key: "shop:default:eur", amount: "100", version: 1 });
 await assert.rejects(() => f.extension.validateDraftPlacement(f.input, { container: f.scope }), /minimum|Minimum/);
 assert(!f.state.reads.some(read => read.startsWith("cart:")));
});
test("Draft respects the current Company group amount list", async () => {
 const f = fixture(); f.state.policies.push({ policy_key: "shop:default:eur", amount: "100", version: 1 }); f.state.rules.push({ rule_key: "group-min", name: "Group minimum", kind: "amount", product_id: null, variant_id: null, currency_code: "eur", audience: "groups", audience_ids: { ids: ["group_a"] }, value: "50", version: 1 });
 await f.extension.validateDraftPlacement(f.input, { container: f.scope }); f.state.groups = [];
 await assert.rejects(() => f.extension.validateDraftPlacement(f.input, { container: f.scope }), /minimum|Minimum/);
});
test("a legacy disabled switch cannot neutralize an installed Draft rule or grant authorization", async () => {
 const f = fixture(); f.state.enabled = false; f.native.items[0].raw_quantity.value = "3"; f.refresh();
 await assert.rejects(() => f.extension.validateDraftPlacement(f.input, { container: f.scope }), /multiple of 2/);
 f.native.items[0].raw_quantity.value = "4"; f.refresh();
 await f.extension.validateDraftPlacement(f.input, { container: f.scope });
 assert.equal(await f.extension.prepareDraftPlacement(f.input, { container: f.scope }), undefined);
});
test("unsafe native Draft quantities are refused rather than rounded to integers", async () => {
 const f = fixture(); f.native.items[0].raw_quantity.value = "9007199254740993"; f.refresh();
 await assert.rejects(() => f.extension.validateDraftPlacement(f.input, { container: f.scope }), /quantity|integer/i);
});
