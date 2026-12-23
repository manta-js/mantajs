import "reflect-metadata";
import assert from "node:assert/strict";
import { test } from "node:test";
import { createMedusaContainer, ContainerRegistrationKeys, Modules, MedusaError } from "@medusajs/framework/utils";
import { asValue } from "@medusajs/framework/awilix";
import { addCompanyCartLineItemIntent } from "../src/lib/company-cart-line-item-intents";
import { addNativeCartLineItemIntent } from "../../create-manta-app/application/apps/backend/src/lib/native-cart-line-item-intents";

const intent_id = "9ef815d4-0b4d-40e6-a3dd-205ba2bac643", items = [{ variant_id: "variant", quantity: 2 }];
function fixture(company: boolean, options: { revoked?: boolean; inactive?: boolean; foreign?: boolean; frozen?: boolean; payment?: boolean; pending?: boolean; metadataCompany?: boolean; nativeBinding?: boolean; revokedBeforeResponse?: boolean } = {}) {
  const sequence: string[] = [], scope = createMedusaContainer(); let buyerReads = 0;
  const cart = { id: "cart", currency_code: "eur", sales_channel_id: "channel", customer_id: "another_historical_creator", metadata: options.metadataCompany ? { b2b_context: { company_id: "company" } } : {}, completed_at: null, items: [] };
  const binding = { schema_version: 1, intent_id, cart_id: cart.id, actor_id: company ? "customer" : "guest", scope: company ? { type: "company", company_id: "company" } : { type: "personal" }, items };
  const execution = { state: options.pending ? "invoking" : "done", context: { data: { payload: binding } } };
  const core = {
    retrieveCompany: async () => ({ id: "company", status: options.inactive ? "inactive" : "active", currency_code: "eur" }),
    listBuyers: async () => { sequence.push("buyer"); buyerReads++; return options.revoked || (options.revokedBeforeResponse && buyerReads >= 3) ? [] : [{ id: "buyer", company_id: "company", customer_id: "customer", active: true, role: "member" }]; },
    listCartContexts: async () => [{ cart_id: "cart", company_id: options.foreign ? "foreign" : "company" }],
    getPurchaseState: async () => ({ state: "open" }),
    listCheckoutAttempts: async () => options.payment ? [{ id: "attempt", state: "prepared" }] : [],
    extensions: { has: () => Boolean(options.frozen), authorizeCompanyAction: async () => { throw new MedusaError(MedusaError.Types.FORBIDDEN, "Approval candidate is frozen"); } },
  };
  scope.register({
    [Modules.CUSTOMER]: asValue({ retrieveCustomer: async () => ({ id: "customer", has_account: true }) }),
    [ContainerRegistrationKeys.QUERY]: asValue({ graph: async () => { sequence.push("cart"); return { data: [structuredClone(cart)] }; } }),
    [ContainerRegistrationKeys.REMOTE_QUERY]: asValue(async () => [structuredClone(cart)]),
    [ContainerRegistrationKeys.CONFIG_MODULE]: asValue({ modules: {
      workflows: { resolve: "@medusajs/medusa/workflow-engine-redis", options: { redis: { redisUrl: "redis://private-configuration/0" } } },
      locking: { resolve: "@medusajs/medusa/locking", options: { providers: [{ resolve: "@medusajs/medusa/locking-redis", is_default: true, options: { redisUrl: "redis://private-configuration/0" } }] } },
    } }),
    [Modules.WORKFLOW_ENGINE]: asValue({
      retrieveWorkflowExecution: async () => { sequence.push("receipt"); return execution; },
      run: async () => { sequence.push("run"); return { acknowledgement: { hasFinished: false, hasFailed: false } }; },
    }),
  });
  if (company || options.nativeBinding) scope.register({ b2b_core: asValue(core) });
  const req: any = { scope, headers: company ? { "x-manta-company-id": "company" } : {}, params: company ? { cart_id: "cart" } : { id: "cart" }, body: { intent_id, items }, publishable_key_context: { sales_channel_ids: ["channel"] }, ...(company ? { auth_context: { actor_type: "customer", actor_id: "customer" } } : {}) };
  const res: any = { statusCode: 200, headers: {}, setHeader(name: string, value: string) { this.headers[name] = value; }, status(value: number) { this.statusCode = value; return this; }, json(value: any) { this.body = value; return this; } };
  return { req, res, sequence, cart };
}
test("Company cached intent checks the actual active Member; Cart creator is not a private ACL", async () => {
  const f = fixture(true); await addCompanyCartLineItemIntent(f.req, f.res);
  assert.equal(f.res.statusCode, 200); assert.equal(f.res.body.intent_id, intent_id); assert.equal(f.res.body.status, "completed"); assert.equal(f.res.body.cart.id, "cart");
  assert(f.sequence.indexOf("buyer") < f.sequence.indexOf("receipt")); assert.equal(f.sequence.includes("run"), false);
});
for (const options of [{ revoked: true }, { inactive: true }, { foreign: true }, { frozen: true }, { payment: true }])
  test(`Company authorization before cached reply: ${JSON.stringify(options)}`, async () => {
    const f = fixture(true, options); await assert.rejects(addCompanyCartLineItemIntent(f.req, f.res)); assert.equal(f.sequence.includes("receipt"), false); assert.equal(f.sequence.includes("run"), false);
  });
test("Company membership is checked again before returning the refreshed Cart", async () => {
  const f = fixture(true, { revokedBeforeResponse: true }); await assert.rejects(addCompanyCartLineItemIntent(f.req, f.res), /access is not available/); assert.equal(f.res.body, undefined);
});
test("a global User does not become a Company Customer actor", async () => {
  const f = fixture(true); f.req.auth_context.actor_type = "user"; await assert.rejects(addCompanyCartLineItemIntent(f.req, f.res), /Customer authentication/); assert.deepEqual(f.sequence, []);
});
for (const company of [true, false])
  test(`${company ? "Company" : "native B2C"} pending replies contain no Cart or false completion`, async () => {
    const f = fixture(company, { pending: true }); await (company ? addCompanyCartLineItemIntent : addNativeCartLineItemIntent)(f.req, f.res);
    assert.equal(f.res.statusCode, 202); assert.deepEqual(f.res.body, { intent_id, status: "pending" });
  });
test("native B2C completes without a Core registration or changing customer identity", async () => {
  const f = fixture(false); assert.equal(f.req.scope.hasRegistration("b2b_core"), false); await addNativeCartLineItemIntent(f.req, f.res);
  assert.equal(f.res.statusCode, 200); assert.equal(f.res.body.status, "completed"); assert.equal(f.res.body.cart.customer_id, "another_historical_creator");
});
for (const options of [{ metadataCompany: true }, { nativeBinding: true }])
  test(`native Cart intent cannot take over a Company Cart: ${JSON.stringify(options)}`, async () => {
    const f = fixture(false, options); await assert.rejects(addNativeCartLineItemIntent(f.req, f.res), /company-scoped/); assert.equal(f.sequence.includes("receipt"), false);
  });
test("both routes reject a Cart outside the publishable key's channel before receipt lookup", async () => {
  for (const company of [true, false]) { const f = fixture(company); f.req.publishable_key_context.sales_channel_ids = ["foreign"]; await assert.rejects((company ? addCompanyCartLineItemIntent : addNativeCartLineItemIntent)(f.req, f.res), /Sales channel/); assert.equal(f.sequence.includes("receipt"), false); }
});
test("body identity, roles, prices and invalid UUIDs cannot override server bindings", async () => {
  for (const company of [true, false]) for (const patch of [{ intent_id: "not-a-uuid" }, { actor_id: "other" }, { company_id: "other" }, { role: "admin" }, { items: [{ variant_id: "variant", quantity: 2, unit_price: 0 }] }]) {
    const f = fixture(company); f.req.body = { ...f.req.body, ...patch };
    await assert.rejects((company ? addCompanyCartLineItemIntent : addNativeCartLineItemIntent)(f.req, f.res)); assert.equal(f.sequence.includes("receipt"), false);
  }
});
test("a second company cart cannot receive another cart's product intent", async () => {
  const f = fixture(true);
  f.cart.id = "second-cart";
  await assert.rejects(addCompanyCartLineItemIntent(f.req, f.res), /Business cart attribution/);
  assert(!f.sequence.includes("receipt"));
  assert(!f.sequence.includes("run"));
});
