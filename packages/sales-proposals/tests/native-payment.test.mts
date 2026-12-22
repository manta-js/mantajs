import assert from "node:assert/strict";
import test from "node:test";
import { Modules } from "@medusajs/framework/utils";
import { checkNativeProvider, createNativePayment } from "../src/negotiation/lib/native-payment.ts";

const provider = "pp_system_default";
const draft = { id: "draft", total: 418, region_id: "region", currency_code: "eur" };
function fixture(enabled = true, regional = true, overrides = {}) {
  const calls: any[] = [];
  const payment = {
    listPaymentProviders: async () => enabled ? [{ id: provider }] : [],
    retrievePaymentCollection: async () => ({ amount: 418, currency_code: "eur", ...overrides }),
    createPaymentSession: async (...args: any[]) => { calls.push(args); return { id: "session" }; },
  };
  const query = { graph: async ({entity}: any) => ({data: [entity === "region"
    ? { payment_providers: regional ? [{ id: provider }] : [] }
    : { payment_collections: [{ id: "collection" }] }]}) };
  return { calls, scope: { resolve: (key: string) => key === Modules.PAYMENT ? payment : query } as any };
}

test("positive draft requires the active regional provider, zero needs none", async () => {
  const { scope } = fixture();
  await checkNativeProvider(scope, draft, provider);
  await checkNativeProvider(scope, { ...draft, total: 0 });
  for (const id of [undefined, "unknown"])
    await assert.rejects(checkNativeProvider(scope, draft, id));
  for (const f of [fixture(false), fixture(true, false)])
    await assert.rejects(checkNativeProvider(f.scope, draft, provider));
});

test("native checkout binds one session to the existing draft collection at the final total", async () => {
  const { scope, calls } = fixture();
  const result = await createNativePayment(scope, draft, provider);
  assert.deepEqual(result.payments, [{session:{id:"session"}}]);
  assert.equal(calls.length, 1);
  assert.equal(calls[0][0], "collection");
  assert.equal(calls[0][1].amount, 418);
  assert.equal(calls[0][1].currency_code, "eur");
});

test("stale or funded collections never start another payment", async () => {
  for (const data of [{amount:408}, {currency_code:"usd"}, {payments:[{}]}, {payment_sessions:[{}]}]) {
    const {scope, calls} = fixture(true, true, data);
    await assert.rejects(createNativePayment(scope, draft, provider));
    assert.equal(calls.length, 0);
  }
});
