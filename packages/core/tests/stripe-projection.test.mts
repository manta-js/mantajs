import assert from "node:assert/strict";
import test from "node:test";
import { projectStripePayments, stripeProvider } from "../src/lib/stripe-projection.ts";

test("only the payer response can return a Stripe secret, only for the bound session", () => {
  const session = {
    id: "s1", status: "pending", provider_id: stripeProvider,
    data: { id: "pi_1", client_secret: "pi_1_secret_fixture", metadata: { session_id: "s1", private: true } },
    context: { private: true }, client_data: { private: true },
  };
  const payment_collection = { payment_sessions: [session, { ...session, id: "s2" }] };
  const response = { payment_collection, cart: { payment_collection }, orders: [{ payment_collections: [{ payments: [{ ...session, id: "pay" }] }] }] };
  for (const id of [undefined, "different"]) {
    assert.doesNotMatch(JSON.stringify(projectStripePayments(response, id)), /secret|private/);
  }
  const visible = projectStripePayments(response, "s1");
  assert.deepEqual(visible.payment_collection.payment_sessions[0].data, { client_secret: session.data.client_secret });
  assert.doesNotMatch(JSON.stringify(visible.payment_collection.payment_sessions[1]), /secret/);
  assert.doesNotMatch(JSON.stringify(visible.orders), /secret/);
  assert.doesNotMatch(JSON.stringify(visible), /private/);
  assert.ok(session.context.private);
  assert.deepEqual(projectStripePayments({ ...session, status: "authorized" }, "s1").data, {});
  const system = { ...session, provider_id: "pp_system_default" };
  assert.deepEqual(projectStripePayments(system), system);
});

test("authorization to return a secret is confined to the initiating HTTP response", async () => {
  const { allowStripeHandoff, protectStripeSessions } = await import("../src/lib/stripe-projection.ts");
  function response() {
    const res: any = { json: (body: any) => body, setHeader: (name: string, value: string) => res[name] = value };
    protectStripeSessions(res);
    return res;
  }
  const owner = response(), colleague = response();
  const body = { payment_collection: { payment_sessions: [{
    id: "s1", status: "pending", provider_id: stripeProvider,
    data: { id: "pi_1", client_secret: "pi_1_secret_fixture", metadata: { session_id: "s1" } },
  }] } };
  allowStripeHandoff(owner, "s1");
  assert.equal(owner["Cache-Control"], "private, no-store");
  assert.match(JSON.stringify(owner.json(body)), /secret_fixture/);
  assert.doesNotMatch(JSON.stringify(colleague.json(body)), /secret/);
});

test("Stripe cannot be updated through the generic client-data route", async () => {
  const { assertCartPaymentSession } = await import("../src/lib/cart-hold.ts");
  const payment_collection = { id: "pc", payment_sessions: [
    { id: "stripe", provider_id: stripeProvider }, { id: "other", provider_id: "pp_system_default" },
  ] };
  assert.throws(() => assertCartPaymentSession({ payment_collection }, "stripe", "pc"), /directly to Stripe/);
  assert.equal(assertCartPaymentSession({ payment_collection }, "other", "pc"), payment_collection);
});
