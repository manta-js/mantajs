import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";
import ts from "typescript";
import { publicSnapshot } from "../src/negotiation/lib/policy.ts";
import { merchandiseSignature } from "../src/negotiation/lib/deferred-delivery.ts";
import { fakePg } from "./negotiation/fake-pg.ts";
const file = new URL("../src/negotiation/lib/checkout-delivery.ts", import.meta.url);
const source = await readFile(file, "utf8");
const require = createRequire(file);
function fixture() {
  const calls: any[] = [];
  const native: any = { id: "draft", version: 3, customer_id: "contact", email: "contact@example.test", is_draft_order: true, total: 100, currency_code: "eur", region_id: "region", sales_channel_id: "channel", items: [{ id: "item", title: "Custom physical product", quantity: 1, unit_price: 100, requires_shipping: true }], shipping_methods: [], payment_collections: [], metadata: {} };
  const p: any = { id: "proposal", draft_order_id: native.id, company_id: "company", origin: "merchant", revision: 1, stage: "negotiation", status: "published", history: [], published_snapshot: { ...publicSnapshot(native), delivery_deferred: { version: 1, merchandise_hash: merchandiseSignature(native) } } };
  const address = { id: "address", company_id: "company", kind: "shipping", address_1: "1 Factory", city: "Paris", country_code: "fr", phone: "123" };
  const options = ["a", "b"].map(id => ({ id: `option_${id}`, name: `Shipping ${id}`, shipping_profile_id: `profile_${id}`, price_type: "flat", provider: { is_enabled: true } }));
  const modules: any = {
    b2b_proposition_financial_connection: fakePg(), customer: { retrieveCustomer: async () => ({ id: "buyer" }) },
    b2b_core: { retrieveCompany: async () => ({ id: "company", status: "active", currency_code: "eur" }), listBuyers: async () => [{ id: "member", customer_id: "buyer", company_id: "company", active: true, role: "admin" }], listOrderContexts: async () => [{ order_id: native.id, company_id: "company" }], listCompanyAddresses: async (filter: any) => filter.kind === "billing" ? [{...address,id:"billing",kind:"billing"}] : [address] },
    b2b_proposition_management: { negotiationFeatures: new Set(["sales-proposals"]), retrieveProposition: async () => p, listPropositionPlacementAttempts: async () => [], listPropositionAcceptances: async () => [] },
    query: { graph: async ({ entity }: any) => ({ data: entity === "order" ? [structuredClone(native)] : entity === "shipping_options" ? options : entity === "sales_channel" ? [{ id: "channel", is_disabled: false }] : [] }) },
    region: { retrieveRegion: async () => ({ id: "region", currency_code: "eur" }) },
    fulfillment: { retrieveShippingOption: async (id: string) => options.find(option => option.id === id), listShippingProfiles: async () => [{ id: "profile_a", name: "Frozen" }, { id: "profile_b", name: "Ambient" }] },
    order: { listOrderChanges: async () => [], updateOrders: async (data: any) => { if (Array.isArray(data)) for (const row of data) Object.assign(native, row); calls.push({ name: "metadata", data }); } },
  };
  const scope: any = { hasRegistration: () => false, resolve: (key: string) => { assert(key in modules, key); return modules[key]; } };
  const workflow = (name: string) => () => ({ run: async ({ input }: any) => {
    calls.push({ name, input });
    if (name === "listShippingOptionsForOrderWorkflow") return { result: options };
    if (name === "fetchShippingOptionForOrderWorkflow") { assert.equal(input.order_id, native.id); assert.equal(input.currency_code,"eur"); return {result:{calculated_price:{calculated_amount:input.shipping_option_id==="option_a"?0:"12.50"}}}; }
    if (name === "updateDraftOrderWorkflow") { native.shipping_address = input.shipping_address; native.version++; }
    if (name === "removeDraftOrderShippingMethodWorkflow") native.shipping_methods = native.shipping_methods.filter((method: any) => method.id !== input.shipping_method_id);
    if (name === "addDraftOrderShippingMethodsWorkflow") native.shipping_methods.push({ id: `method_${input.shipping_option_id}`, shipping_option_id: input.shipping_option_id, amount: 10 });
    if (name === "confirmDraftOrderEditWorkflow") { native.version++; native.total = 100 + native.shipping_methods.length * 10; }
    return { result: native };
  } });
  const exports: any = {};
  vm.runInContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, vm.createContext({ exports, require(id: string) {
    if (id === "@medusajs/medusa/core-flows") return new Proxy({}, { get: (_target, name: string) => workflow(name) });
    if (id === "./shipping-promotions") return { refreshShippingPromotions: async () => {} };
    return require(id);
  } }));
  const req: any = { scope, params: { company_id: "company", proposition_id: p.id }, auth_context: { actor_type: "customer", actor_id: "buyer" }, body: { revision: 1, draft_version: 3, shipping_address_id: address.id } };
  return { calls, native, p, req, api: exports, res: { json: (body: any) => body, setHeader() {} } };
}
test("public checkout selector preserves native Draft and immutable offer while native workflows price every selected shipping profile", async () => {
  const f = fixture(); const original = structuredClone(f.p.published_snapshot);
  const initial = await f.api.getCheckoutDelivery(f.req, f.res); assert.equal(initial.ready, false);
  assert.equal(initial.shipping_options.length,0);
  const address = await f.api.selectCheckoutDelivery(f.req, f.res); assert.equal(address.ready, false);
  assert.deepEqual(Array.from(address.shipping_options, (option: any) => option.shipping_profile_name), ["Frozen", "Ambient"]);
  assert.deepEqual(Array.from(address.shipping_options, (option: any) => option.amount), [0,12.5]);
  f.req.body = { revision: 1, draft_version: address.draft_version, shipping_option_ids: ["option_a", "option_b"] };
  const selected = await f.api.selectCheckoutDelivery(f.req, f.res);
  assert.equal(selected.ready, true);
  assert.equal(f.native.metadata.b2b_proposal_checkout_delivery?.ready, true, "The final envelope must persist through the native UpdateOrderDTO[] overload");
  assert.equal((await f.api.getCheckoutDelivery(f.req, f.res)).ready, true, "A fresh DTO must observe persisted delivery readiness");
  assert.equal(selected.order.id, "draft"); assert.equal(selected.quote_total, 120);
  assert.deepEqual(Array.from(selected.selected_shipping_option_ids), ["option_a", "option_b"]);
  assert.deepEqual(f.p.published_snapshot, original); assert.equal(f.p.revision, 1);
  const writes = f.calls.filter(call => call.name === "addDraftOrderShippingMethodsWorkflow");
  assert.equal(writes.length, 2);
  for (const write of writes) assert.deepEqual(Object.keys(write.input).sort(), ["order_id", "shipping_option_id"]);
  assert.equal(f.calls.find(call => call.name === "updateDraftOrderWorkflow").input.user_id, "buyer");
});
test("public checkout rejects unlisted or duplicate native options before delivery mutation", async () => {
  for (const body of [ { shipping_option_ids: ["option_a", "option_a"] }, { shipping_option_ids: ["option_a"], shipping_option_id: "option_b" }, { shipping_option_ids: ["foreign"] } ]) {
    const f = fixture(); f.req.body = { revision: 1, draft_version: 3, ...body };
    await assert.rejects(f.api.selectCheckoutDelivery(f.req, f.res));
    assert.equal(f.calls.filter(call => call.name === "addDraftOrderShippingMethodsWorkflow").length, 0);
  }
});


test("a new published revision drops stale checkout ownership and address while retaining the current-revision owner lock", async () => {
  const f = fixture();
  f.native.shipping_address = { address_1: "1 Factory", city: "Paris", country_code: "fr", phone: "123" };
  f.native.metadata.b2b_proposal_checkout_delivery = { proposition_id: f.p.id, company_id: f.p.company_id, revision: 1, customer_id: "former-buyer", shipping_address_id: "foreign-address", ready: false };
  f.p.revision = 2;
  f.req.body = { revision: 2, draft_version: 3, shipping_option_ids: ["option_a"] };
  const selected = await f.api.selectCheckoutDelivery(f.req, f.res);
  assert.equal(selected.ready, true);
  assert.equal(selected.selected_shipping_address_id, null, "Never carry an address ID from an obsolete envelope");
  assert.equal(f.native.metadata.b2b_proposal_checkout_delivery.customer_id, "buyer");
  assert.equal(f.native.metadata.b2b_proposal_checkout_delivery.revision, 2);
  f.native.metadata.b2b_proposal_checkout_delivery.customer_id = "other-current-buyer";
  f.req.body.draft_version = selected.draft_version;
  await assert.rejects(f.api.selectCheckoutDelivery(f.req, f.res), /Another Company Buyer/i);
});


test("GET never advertises an obsolete revision's checkout address or readiness", async () => {
  const f = fixture();
  f.native.metadata.b2b_proposal_checkout_delivery = { proposition_id: f.p.id, company_id: f.p.company_id, revision: 1, customer_id: "former-buyer", shipping_address_id: "foreign-address", ready: true };
  f.p.revision = 2;
  const view = await f.api.getCheckoutDelivery(f.req, f.res);
  assert.equal(view.ready, false);
  assert.equal(view.selected_shipping_address_id, null);
});
