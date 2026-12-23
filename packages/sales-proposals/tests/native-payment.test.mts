import assert from "node:assert/strict";
import test from "node:test";
import { Modules } from "@medusajs/framework/utils";
import { stripeHandoff, stripeProvider, canFinalizeSession, checkNativeProvider, createNativePayment } from "../src/negotiation/lib/native-payment.ts";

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

test("Stripe requires enablement in both module and region", async () => {
  const stripe = "pp_stripe_stripe";
  for (const [enabled, regional] of [[true,true], [true,false], [false,true]]) {
    const scope = { resolve: (key:string) => key === Modules.PAYMENT
      ? {listPaymentProviders:async()=>enabled?[{id:stripe}]:[]}
      : {graph:async()=>({data:[{payment_providers:regional?[{id:stripe}]:[]}]})} } as any;
    if (enabled && regional) await checkNativeProvider(scope, draft, stripe);
    else await assert.rejects(checkNativeProvider(scope, draft, stripe));
  }
});

test("Stripe handoff is scoped to one buyer, draft, collection and final total", () => {
  const claim = { session_id: "s1", provider_id: stripeProvider, payment_collection_id: "pc", amount: 418, currency_code: "eur" };
  const attempt = { state: "session_bound", customer_id: "buyer", draft_order_id: draft.id, payment_sessions: [claim] };
  const session = { ...claim, id: "s1", status: "pending", data: { id: "pi_1", client_secret: "pi_1_secret_fixture", metadata: { session_id: "s1", private: true } } };
  assert.deepEqual(stripeHandoff(session, attempt, draft, "buyer"), { id:"s1", data: { client_secret: "pi_1_secret_fixture" } });
  assert.throws(() => stripeHandoff(session, attempt, draft, "other"));
  assert.throws(() => stripeHandoff(session, attempt, { ...draft, total: 419 }, "buyer"));
  assert.throws(() => stripeHandoff(session, { ...attempt, state: "placed" }, draft, "buyer"));
  for (const patch of [{id: "other"}, {provider_id: provider}, {payment_collection_id: "other"},
    {amount: 419}, {currency_code: "usd"}, {status: "canceled"}, {data: {}}]) {
    assert.throws(() => stripeHandoff({ ...session, ...patch }, attempt, draft, "buyer"));
  }
  assert.equal(canFinalizeSession({ ...session, status:"pending_authorization" }), false);
  assert.equal(canFinalizeSession({ ...session, status:"authorized" }), true);
  assert.equal(canFinalizeSession({ provider_id: provider, status:"pending_authorization" }), true);
});

test("the approving admin reuses the member's exact delivery and alone receives Stripe confirmation", async () => {
  const {checkPlacementDelivery} = await import("../src/negotiation/lib/draft-purchase.ts");
  const {merchandiseSignature, checkoutDeliveryKey} = await import("../src/negotiation/lib/deferred-delivery.ts");
  const {negotiatedDraftSnapshot,draftSnapshotHash} = await import("../src/negotiation/lib/draft-snapshot.ts");
  const order = {...draft, customer_id:"alice",items:[{id:"item",quantity:1,unit_price:408,total:408}], shipping_methods:[{id:"delivery",amount:10}]};
  const proposal = {id:"proposal",company_id:"north",revision:2,published_snapshot:{delivery_deferred:{version:1,merchandise_hash:merchandiseSignature(order)}}};
  const envelope = {company_id:"north",proposition_id:"proposal",revision:2,customer_id:"alice",ready:true,snapshot_hash:draftSnapshotHash(negotiatedDraftSnapshot(order,"north","proposal",2))};
  const native={...order,metadata:{[checkoutDeliveryKey]:envelope}};
  const scope={resolve:()=>({extensions:{list:()=>[{
    placementApproval:true,
    canUseApprovedDelivery:async (input:Record<string,unknown>)=>input.customer_id==="alex"&&input.requester_id==="alice"&&input.draft_order_id==="draft"&&input.revision===2&&input.company_id==="north"&&input.proposition_id==="proposal",
  }]}})} as any;
  assert.equal(await checkPlacementDelivery(scope,proposal,native,"alex"),envelope);
  await assert.rejects(checkPlacementDelivery(scope,proposal,native,"other-admin"));
  await assert.rejects(checkPlacementDelivery(scope,proposal,{...native,total:419},"alex"));
  const claim={session_id:"s1",provider_id:stripeProvider,payment_collection_id:"pc",amount:418,currency_code:"eur"};
  const attempt={state:"session_bound",customer_id:"alex",draft_order_id:native.id,payment_sessions:[claim]};
  const session={...claim,id:"s1",status:"pending",data:{id:"pi_1",client_secret:"pi_1_secret_fixture",metadata:{session_id:"s1"}}};
  for(const buyer of ["alice","other-admin"]) assert.throws(()=>stripeHandoff(session,attempt,native,buyer));
  assert.equal(stripeHandoff(session,attempt,native,"alex").id,"s1");
});
