import type { PaymentSessionDTO } from "@medusajs/framework/types";
import "reflect-metadata";
import assert from "node:assert/strict";
import test from "node:test";
import { asValue } from "@medusajs/framework/awilix";
import { createMedusaContainer, Modules } from "@medusajs/framework/utils";
import { createStep, createWorkflow, StepResponse, WorkflowResponse } from "@medusajs/framework/workflows-sdk";
import { updateCompanyPaymentSessionWorkflow } from "../src/workflows/company-cart-mutations";
import { updatePaymentSession } from "../src/lib/store-parity";
import { persistCartAction } from "../src/lib/cart-action-audit";

function fixture(failProvider = false) {
  const events: any[] = [], sequence: string[] = [];
  const session: any = { id: "session", payment_collection_id: "collection", status: "pending", amount: 10, currency_code: "eur", data: { provider_secret: "never-audit" } };
  const container = createMedusaContainer();
  const svc = {
      listCheckoutAttempts: async () => [],
    retrieveCompany: async () => ({ id: "company", status: "active" }),
    listBuyers: async () => [{ company_id: "company", customer_id: "active-colleague", active: true, role: "member" }],
    listCartContexts: async () => [{ cart_id: "cart", company_id: "company", customer_id: "original-buyer" }],
    getPurchaseState: async () => ({ state: "open" }),
    listCartActivities: async ({ id }: any) => events.filter(row => row.id === id),
    createCartActivities: async (data: any) => { sequence.push("audit"); events.push(data); return data; },
    deleteCartActivities: async (id: string) => { sequence.push("compensate-audit"); const index = events.findIndex(row => row.id === id); if (index >= 0) events.splice(index, 1); },
  };
  const cart = { id: "cart", customer_id: "checkout-customer", payment_collection: { id: "collection", payment_sessions: [session] } };
  container.register({ logger: asValue({ debug() {}, error() {}, info() {}, warn() {} }), b2b_core: asValue(svc),
    [Modules.CUSTOMER]: asValue({ retrieveCustomer: async (id: string) => ({ id }) }),
    [Modules.LOCKING]: asValue({ acquire: async () => { sequence.push("lock"); }, release: async () => { sequence.push("release"); } }),
    [Modules.PAYMENT]: asValue({ retrievePaymentSession: async () => structuredClone(session), updatePaymentSession: async (data: any) => { if (failProvider) throw Error("provider failed"); sequence.push("payment-write"); Object.assign(session, data); return structuredClone(session); } }),
    query: asValue({ graph: async ({ entity }: any) => ({ data: entity === "payment_session" ? [structuredClone(session)] : [cart] }) }),
  });
  return { container, events, sequence, session };
}
const input = { company_id: "company", cart_id: "cart", customer_id: "active-colleague", payment_session_id: "session", client_data: { token: "never-audit", actor_id: "forged" } };

test("real Company Store payment handler persists the successful actual colleague action, never payload secrets or original Buyer", async () => {
  const f = fixture();
  let response: any;
  await updatePaymentSession({ headers: { "x-manta-company-id": "company" }, params: { cart_id: "cart", session_id: "session" }, auth_context: { actor_id: "active-colleague", actor_type: "customer" }, body: { client_data: input.client_data }, scope: f.container } as any, { json: (body: any) => { response = body; } } as any);
  assert.ok(response.cart);
  assert.equal(f.events.length, 1);
  assert.equal(f.events[0].action, "payment_session_updated");
  assert.equal(f.events[0].actor_id, "active-colleague");
  assert.equal(f.events[0].actor_type, "customer");
  assert.ok(f.sequence.indexOf("payment-write") < f.sequence.indexOf("audit"));
  assert.ok(f.sequence.indexOf("audit") < f.sequence.lastIndexOf("release"));
  assert.doesNotMatch(JSON.stringify(f.events), /never-audit|forged|original-buyer|checkout-customer/);
  await updatePaymentSession({ headers: { "x-manta-company-id": "company" }, params: { cart_id: "cart", session_id: "session" }, auth_context: { actor_id: "active-colleague", actor_type: "customer" }, body: { client_data: { token: "next-native-request" } }, scope: f.container } as any, { json() {} } as any);
  assert.equal(f.events.length, 2);
  assert.notEqual(f.events[0].id, f.events[1].id, "independent native SDK workflow contexts produce independent action IDs");
});
test("a failed native payment update leaves no successful action", async () => {
  const f = fixture(true);
  const result = await updateCompanyPaymentSessionWorkflow(f.container).run({ input, throwOnError: false });
  assert.ok(result.errors.length);
  assert.deepEqual(f.events, []);
});
const failAfter = createStep("cart-audit-test-later-failure", async (_data: PaymentSessionDTO): Promise<StepResponse<undefined>> => { throw Error("later failure"); });
const parent = createWorkflow("cart-audit-test-parent", (data: typeof input) => {
  const changed = updateCompanyPaymentSessionWorkflow.runAsStep({ input: data });
  failAfter(changed);
  return new WorkflowResponse(changed);
});
test("real workflow compensation removes action and restores payment if a later parent step fails", async () => {
  const f = fixture();
  const result = await parent(f.container).run({ input, throwOnError: false });
  assert.ok(result.errors.length);
  assert.ok(f.sequence.includes("audit"));
  assert.ok(f.sequence.includes("compensate-audit"));
  assert.deepEqual(f.events, []);
  assert.deepEqual(f.session.data, { provider_secret: "never-audit" });
});
test("same successful workflow identity deduplicates replay; independent actions remain distinct", async () => {
  const f = fixture();
  const action = { cart_id: "cart", company_id: "company", customer_id: "active-colleague", action: "item_updated" as const, details: { item_id: "item", quantity: 2, email: "secret", client_data: { secret: true } } };
  const first = await persistCartAction(f.container, action, "step-one");
  assert.equal(await persistCartAction(f.container, action, "step-one"), first);
  await persistCartAction(f.container, action, "step-two");
  assert.equal(f.events.length, 2);
  assert.deepEqual(f.events[0].details, { item_id: "item", quantity: 2 });
  await assert.rejects(() => persistCartAction(f.container, { ...action, customer_id: undefined }, "missing-actor"));
});
