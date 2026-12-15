import test from "node:test";
import assert from "node:assert/strict";
import { createMedusaContainer, Modules } from "@medusajs/framework/utils";
import { asValue } from "@medusajs/framework/awilix";
import * as http from "../src/lib/http";
import { listCartIntentWorkflow } from "../src/workflows/cart-intents";
import { guardListCartIntentRunner } from "../src/lib/cart-intents";

// Public controller with native service ports. Native Redis/Cart effects are
// qualified separately; these tests cover authorization and durable input binding.
const intent = "9ef815d4-0b4d-40e6-a3dd-205ba2bac643";
function fixture(company = false) {
  const scope = createMedusaContainer(); let execution: any = null, runs = 0, active = true;
  const settings = { enabled: true, personal_enabled: true, company_enabled: true, templates_enabled: true };
  const list = { id: "list_1", title: "Mine", scope: company ? "company" : "personal", company_id: company ? "co_1" : null, customer_id: company ? null : "cus_1", published: false, items: [{ id: "item_a", variant_id: "variant_a", quantity: 2 }, { id: "item_b", variant_id: "variant_b", quantity: 3 }] };
  const cart = { id: "cart_1", customer_id: company ? "historic_creator" : "cus_1", sales_channel_id: "sc_1", completed_at: null, metadata: {}, items: [] };
  scope.register({
    lists: asValue({ compositionSettings: settings, listListsSettings: async () => { throw Error("Legacy settings read"); }, retrieveSavedList: async () => list }),
    [Modules.CUSTOMER]: asValue({ retrieveCustomer: async () => ({ id: "cus_1" }) }),
    query: asValue({ graph: async () => ({ data: [cart] }) }),
    b2b_core: asValue({ retrieveCompany: async () => ({ id: "co_1", status: "active" }), listBuyers: async () => active ? [{ company_id: "co_1", customer_id: "cus_1", active: true, role: "employee" }] : [], listCartContexts: async () => company ? [{ company_id: "co_1", cart_id: cart.id }] : [], getPurchaseState: async () => ({ state: "open" }), listCheckoutAttempts: async () => [], extensions: { has: () => false } }),
    configModule: asValue({ modules: { workflows: { resolve: "@medusajs/medusa/workflow-engine-redis", options: { redis: { redisUrl: "redis://private-configuration/0" } } }, locking: { resolve: "@medusajs/medusa/locking", options: { providers: [{ resolve: "@medusajs/medusa/locking-redis", is_default: true, options: { redisUrl: "redis://private-configuration/0" } }] } } } }),
    [Modules.WORKFLOW_ENGINE]: asValue({ retrieveWorkflowExecution: async () => { if (!execution) throw Object.assign(new Error("absent"), { type: "not_found" }); return execution; }, run: async (_id: string, value: any) => { runs++; execution = { state: "done", context: { data: { payload: structuredClone(value.input) } } }; return { acknowledgement: { hasFinished: true, hasFailed: false } }; } }),
  });
  const req: any = { scope, params: { id: list.id, ...(company ? { company_id: "co_1" } : {}) }, query: company ? {} : { context: "personal" }, auth_context: { actor_type: "customer", actor_id: "cus_1" }, publishable_key_context: { sales_channel_ids: ["sc_1"] }, body: { intent_id: intent, cart_id: cart.id } };
  const call = async () => {
    const handler = (http as Record<string, any>).cartIntentPost;
    assert.equal(typeof handler, "function", "Lists must expose a durable Cart intent controller");
    const res: any = { code: 200, body: undefined, setHeader() {}, status(code: number) { this.code = code; return this; }, json(value: any) { this.body = value; return this; } };
    await handler(req, res); return res;
  };
  return { req, list, cart, settings, call, runs: () => runs, payload: () => execution?.context.data.payload, pending: () => { execution.state = "not_started"; }, revoke: () => { active = false; } };
}
for (const company of [false, true]) {
  test(`${company ? "Company" : "personal"}: repeated full gesture runs one durable operation`, async () => {
    const f = fixture(company); const first = await f.call(), second = await f.call();
    assert.equal(first.code, 200); assert.equal(second.body.status, "completed"); assert.equal(f.runs(), 1); assert.equal(f.payload().list_id, f.list.id); assert.equal(f.payload().actor_id, "cus_1"); assert.equal(f.payload().selected_item_ids, null);
  });
  test(`${company ? "Company" : "personal"}: selection order normalizes but different selections conflict`, async () => {
    const f = fixture(company); f.req.body.item_ids = ["item_b", "item_a"]; await f.call(); f.req.body.item_ids.reverse(); assert.equal((await f.call()).code, 200);
    f.req.body.item_ids = ["item_a"]; assert.equal((await f.call()).code, 409); assert.equal(f.runs(), 1);
  });
  test(`${company ? "Company" : "personal"}: ambiguous persisted intent stays pending with no Cart or rerun`, async () => {
    const f = fixture(company); await f.call(); f.pending(); const result = await f.call(); assert.equal(result.code, 202); assert.deepEqual(result.body, { intent_id: intent, status: "pending" }); assert.equal(f.runs(), 1);
  });
  test(`${company ? "Company" : "personal"}: configured list scope and access are checked before cached replay`, async () => {
    const f = fixture(company); await f.call(); f.settings[company ? "company_enabled" : "personal_enabled"] = false; await assert.rejects(f.call); assert.equal(f.runs(), 1);
    f.settings[company ? "company_enabled" : "personal_enabled"] = true; if (company) f.revoke(); else f.list.customer_id = "other"; await assert.rejects(f.call); assert.equal(f.runs(), 1);
  });
  test(`${company ? "Company" : "personal"}: edited list cannot silently change an unknown gesture`, async () => {
    const f = fixture(company); await f.call(); f.list.items[0].quantity = 9; assert.equal((await f.call()).code, 409); assert.equal(f.runs(), 1);
  });
  test(`${company ? "Company" : "personal"}: no role, price or identity is accepted in the body`, async () => {
    for (const patch of [{ intent_id: "bad" }, { role: "admin" }, { actor_id: "other" }, { items: [{ variant_id: "variant_a", quantity: 1, unit_price: 0 }] }]) { const f = fixture(company); Object.assign(f.req.body, patch); await assert.rejects(f.call); assert.equal(f.runs(), 0); }
  });
}

for (const company of [false, true]) {
  test(`${company ? "Company" : "personal"}: a new explicit gesture stays additive`, async () => {
    const f = fixture(company); await f.call(); f.req.body.intent_id = "19f815d4-0b4d-40e6-a3dd-205ba2bac643";
    // The port fixture retains one execution; reset it by using a fresh engine
    // implementation keyed by the native public transaction ID.
    const executions = new Map<string, any>(); let calls = 0;
    f.req.scope.register({ [Modules.WORKFLOW_ENGINE]: asValue({ retrieveWorkflowExecution: async ({ transaction_id }: any) => { if (!executions.has(transaction_id)) throw Object.assign(new Error("absent"), { type: "not_found" }); return executions.get(transaction_id); }, run: async (_id: string, value: any) => { calls++; executions.set(value.transactionId, { state: "done", context: { data: { payload: value.input } } }); return { acknowledgement: { hasFinished: true, hasFailed: false } }; } }) });
    await f.call(); f.req.body.intent_id = "29f815d4-0b4d-40e6-a3dd-205ba2bac643"; await f.call(); assert.equal(calls, 2);
  });
}
test("personal cached replay cannot bypass destination ownership", async () => {
  const f = fixture(); await f.call(); f.cart.customer_id = "foreign"; await assert.rejects(f.call); assert.equal(f.runs(), 1);
});
test("public sales-channel ordering is not a different gesture", async () => {
  const f = fixture(); f.req.publishable_key_context.sales_channel_ids = ["sc_2", "sc_1"]; await f.call(); f.req.publishable_key_context.sales_channel_ids.reverse(); assert.equal((await f.call()).code, 200); assert.equal(f.runs(), 1);
});
for (const workflow of ["manta-saved-list-cart-intent-v1", "lists-add-personal-to-cart"])
for (const action of ["run", "steps/success", "steps/failure"])
  test(`Lists ${workflow} refuses generic ${action}`, () => {
    let next = false; assert.throws(() => guardListCartIntentRunner({ originalUrl: `/admin/workflows-executions/${workflow}/${action}` } as any, {} as any, () => { next = true; }), (error: any) => error.type === "forbidden"); assert.equal(next, false);
  });
test("list source is revalidated under the native Cart lock before child mutation", async () => {
  const f = fixture(); await f.call(); const payload = structuredClone(f.payload()); const sequence: string[] = [];
  f.req.scope.register({ logger: asValue({ info() {}, warn() {}, error() {}, debug() {} }), [Modules.LOCKING]: asValue({ acquire: async () => { sequence.push("lock"); f.list.items[0].quantity = 9; }, release: async () => { sequence.push("release"); } }) });
  await assert.rejects(() => listCartIntentWorkflow(f.req.scope).run({ input: payload }), (error: unknown) => (error as { code?: string }).code === "cart_intent_conflict");
  assert.deepEqual(sequence, ["lock", "release"]);
});

test("whole-list intents preserve lists larger than the direct Cart request cap", async () => {
  const f = fixture(); f.list.items = Array.from({ length: 101 }, (_, index) => ({ id: `item_${index}`, variant_id: `variant_${index}`, quantity: 1 }));
  assert.equal((await f.call()).code, 200); assert.equal(f.payload().items.length, 101);
});
