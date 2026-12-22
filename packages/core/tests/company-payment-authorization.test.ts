import "reflect-metadata";
import assert from "node:assert/strict";
import test from "node:test";
import { asValue } from "@medusajs/framework/awilix";
import { BigNumber, MathBN, ContainerRegistrationKeys, Modules, createMedusaContainer } from "@medusajs/framework/utils";
import { createWorkflow, WorkflowResponse } from "@medusajs/framework/workflows-sdk";
import { createAuthorizedCompanyPaymentStep } from "../src/workflows/company-payment";
import { PAYMENT_PROVIDER_DATA } from "../src/lib/payment-provider-data";
import { createPaymentSessionsWorkflow } from "@medusajs/medusa/core-flows";
import { guardCompanyCartMutation } from "../src/lib/cart-hold";
import { createCompanyCartPaymentWorkflow } from "../src/workflows/company-cart-mutations";
import { isCompensatedCheckoutPreparation } from "../src/extensions/registry";
import { B2BExtensionRegistry, type B2BCheckoutReceipts } from "../src/extensions";
import { withCheckoutActor } from "../src/lib/checkout-actor";
import { paymentCandidate,paymentFingerprint,capturePaymentReview,assertPaymentReview } from "../src/lib/company-payment-snapshot";
import { validateNativeCheckoutPurchase } from "../src/lib/extension-runtime";
import { readCompanyPaymentAuthorization, prepareCompanyPaymentAuthorization, initialPaymentHold, retainPaymentAttempt, commitPaymentAttempt, assertPaymentCartMutable, type PaymentAttempt } from "../src/lib/company-payment-authorization";
import { bootstrapCompanyPaymentAuthorization } from "../src/workflows/hooks/payment-authorization";

const checked={company_id:"company_a",cart_id:"cart_a",customer_id:"member_a"};
function fixture(company=true) {
  const calls={held:0,psp:[] as unknown[],validate:[] as any[],prepare:0,complete:[] as unknown[],compensate:0,capture:0,authorize:0,updates:[] as unknown[]};
  const state={role:"member",allowed:false,active:true,failProvider:false,failCompensation:false,existingOrder:false};
  const cart={id:"cart_a",updated_at:"2026-12-13T00:00:00.000Z",customer_id:"historical_admin",currency_code:"eur",region_id:"reg_a",email:"buyer@example.test",shipping_address:{phone:"0102030405"},total:100,raw_total:{value:"100",precision:20},items:[] as any[],metadata:{b2b_placement:"placement_a"} as Record<string,unknown>,payment_collection:{id:"pc_a",amount:100,raw_amount:{value:"100",precision:20},currency_code:"eur",payment_sessions:[{id:"payses_a",provider_id:"pp_mock",status:"pending"}]}};
  const registry=new B2BExtensionRegistry().register({id:"test.policy",authorizeMemberPlacement:async()=>state.allowed,validatePurchase:async input=>{calls.validate.push(input);},prepareCheckout:async()=>{calls.prepare++;calls.held=1;return{reservation:"original"};},completeCheckout:async input=>{calls.complete.push(input);},compensateCheckout:async()=>{calls.compensate++;if(state.failCompensation)throw Error("ledger release failed");calls.held=0;}});
  const serverAttempt:PaymentAttempt={id:"attempt_a",state:"session_bound",cart_id:cart.id,company_id:"company_a",actor_customer_id:"member_a",buyer_id:"buyer_a",placement_id:"placement_a",preparation_token:"token_initial",order_id:null,provider_attempted_at:null,payment_collection_id:"pc_a",payment_session_id:"payses_a",provider_id:"pp_mock",idempotency_key:"manta-checkout:cart_a:placement_a",snapshot:paymentCandidate(cart),snapshot_fingerprint:paymentFingerprint(paymentCandidate(cart)),authority_fingerprint:paymentFingerprint({customer_id:"member_a",buyer_id:"buyer_a",role:"member",active:true,company_id:"company_a",status:"active",currency_code:"eur"}),receipts:{}};
  const attempts:PaymentAttempt[]=[serverAttempt];
  const core={getPurchaseState:async()=>({state:"open"}),extensions:registry,retrieveCompany:async()=>({id:"company_a",status:"active",currency_code:"eur"}),listBuyers:async()=>state.active?[{id:"buyer_a",company_id:"company_a",customer_id:"member_a",active:true,role:state.role}]:[],listCartContexts:async()=>company?[{cart_id:"cart_a",company_id:"company_a",customer_id:"historical_admin"}]:[],
    listCheckoutAttempts:async(filters:Record<string,unknown>)=>attempts.filter(row=>Object.entries(filters).every(([key,value])=>Array.isArray(value)?value.includes(row[key as keyof PaymentAttempt]):row[key as keyof PaymentAttempt]===value)),
    createCheckoutAttempts:async(input:Record<string,unknown>)=>{const value={id:"attempt_new",...input}as PaymentAttempt;attempts.push(value);return value;},
    updateCheckoutAttempts:async(input:Record<string,unknown>)=>{const value=attempts.find(row=>row.id===input.id)!;Object.assign(value,input);return value;},
    listOrderContexts:async()=>state.existingOrder?[{company_id:"company_a",order_id:"order_a",placed_by_actor_type:"customer",placed_by_actor_id:"member_a"}]:[],
    markCheckoutAttemptReconciliation:async(id:string)=>{const a=attempts.find(row=>row.id===id)!;if(a.state!=="committed")a.state="reconciliation_required";},
    bindCheckoutAttemptOrder:async(id:string,orderId:string)=>{const a=attempts.find(row=>row.id===id)!;if(a.order_id && a.order_id!==orderId)return false;a.order_id=orderId;a.state="completing";return true;},
    createOrderPlacements:async()=>({id:"placement_a"}),
    claimCheckoutAttemptPreparation:async(id:string,previous:string,token:string)=>{const a=attempts.find(row=>row.id===id)!;if(a.state!=="preparing"||a.preparation_token!==previous)return false;a.preparation_token=token;return true;},
    finishCheckoutAttemptPreparation:async(id:string,token:string,receipts:B2BCheckoutReceipts)=>{const a=attempts.find(row=>row.id===id)!;if(a.state!=="preparing"||a.preparation_token!==token)return false;a.receipts=receipts;a.state="prepared";return true;},
    cancelCheckoutAttemptPreparation:async(id:string,token:string,_reason:string,receipts:B2BCheckoutReceipts)=>{const a=attempts.find(row=>row.id===id)!;if(a.state!=="preparing"||a.preparation_token!==token)return false;a.receipts=receipts;a.state="reconciliation_required";return true;},
    completeCheckoutAttemptCancellation:async(id:string,token:string)=>{const a=attempts.find(row=>row.id===id)!;if(a.state!=="reconciliation_required"||a.preparation_token!==token||a.payment_session_id||a.order_id||a.provider_attempted_at)return false;a.state="canceled";return true;},
    claimCheckoutAttemptForProvider:async(id:string)=>{const a=attempts.find(row=>row.id===id)!;if(a.state!=="prepared")return false;a.state="provider_pending";a.provider_attempted_at=new Date();return true;},
    bindCheckoutAttemptSession:async(id:string,sessionId:string)=>{const a=attempts.find(row=>row.id===id)!;if(!["provider_pending","session_bound"].includes(a.state))return false;a.payment_session_id=sessionId;a.state="session_bound";return true;},
    markCheckoutAttemptAmbiguous:async(id:string)=>{attempts.find(row=>row.id===id)!.state="reconciliation_required";},
  };
  const payment={listPaymentProviders:async()=>[{id:"pp_mock",is_enabled:true}],marker:"native receiver",createAccountHolder:async()=>({id:"holder_a",provider_id:"pp_mock"}),async createPaymentSession(id:string,input:unknown){assert.equal(this.marker,"native receiver");calls.psp.push({id,input});if(state.failProvider)throw Error("transport interrupted");return{id:"payses_a",data:{client_secret:"synthetic_secret"},status:"pending"};},retrievePaymentSession:async()=>({id:"payses_a",data:{client_secret:"synthetic_secret"},status:"pending"}),deletePaymentSession:async(_id?:string)=>{},authorizePaymentSession:async(_id?:string)=>{calls.authorize++;return{id:"pay_a"};},capturePayment:async(_data?:unknown)=>{calls.capture++;return{id:"pay_a"};},updatePaymentSession:async(input:unknown)=>{calls.updates.push(input);return{id:"payses_a"};}};
  const container=createMedusaContainer();container.register({[Modules.LOCKING]:asValue({acquire:async()=>{},release:async()=>true}),b2b_core:asValue(core),[Modules.CUSTOMER]:asValue({retrieveCustomer:async(id:string)=>({id})}),[Modules.CART]:asValue({updateCarts:async(_id:string,input:{metadata:Record<string,unknown>})=>Object.assign(cart,input)}),[ContainerRegistrationKeys.QUERY]:asValue({graph:async({entity,filters}:any)=>({data:entity==="order_cart"?(filters.order_id||state.existingOrder?[{cart_id:"cart_a",order_id:"order_a"}]:[]):entity==="cart"?[cart]:entity==="payment_collection"?[{id:"pc_a",cart:{id:cart.id,region_id:"reg_a"}}]:entity==="payment_session"?[{id:"payses_a",provider_id:"pp_mock",payment_collection_id:"pc_a",context:{manta_checkout_attempt_id:attempts[0]?.id}}]:entity==="payment"?[{id:"pay_a",payment_session_id:"payses_a"}]:entity==="region"?[{id:"reg_a",payment_providers:[{id:"pp_mock"}]}]:[]})}),[ContainerRegistrationKeys.REMOTE_QUERY]:asValue(async({entryPoint}:any)=>entryPoint==="payment_collection"?[{id:"pc_a",amount:100,currency_code:"eur",payment_sessions:[]}]:entryPoint==="customer"?[{id:"member_a",email:"buyer@example.test",addresses:[],account_holders:[{id:"holder_a",provider_id:"pp_mock"}]}]:[]),[Modules.PAYMENT]:asValue(payment),logger:asValue({info(){},warn(){},error(){},debug(){}})});
  const native=()=>createPaymentSessionsWorkflow(container).run({input:{payment_collection_id:"pc_a",provider_id:"pp_mock",customer_id:"member_a"}});
  const install=async()=>bootstrapCompanyPaymentAuthorization(container);
  return{container,cart,core,calls,serverAttempt,state,attempts,payment,native,install};
}

test("verified Member cannot obtain a PSP session before placement authorization",async()=>{
  const f=fixture();f.attempts.length=0;f.cart.payment_collection.payment_sessions=[];
  await assert.rejects(()=>withCheckoutActor(checked,f.container,f.native));assert.equal(f.calls.psp.length,0);
});
test("native personal session creation stays available through installed guard",async()=>{
  const f=fixture(false);await f.install();const{result}=await f.native();assert.equal(f.calls.psp.length,1);assert.equal(result.id,"payses_a");
});
test("callback restores server attempt actor, never cart creator",async()=>{
  const f=fixture();f.state.allowed=true;await validateNativeCheckoutPurchase(f.container,f.cart);assert.equal(f.calls.validate[0].actor.id,"member_a");assert.equal(f.calls.validate[0].customer_id,"member_a");assert.notEqual(f.calls.validate[0].actor.id,f.cart.customer_id);
});
test("callback without durable receipt rejects forged client metadata",async()=>{
  const f=fixture();f.attempts.length=0;Object.assign(f.cart.metadata,{checkout_actor:"historical_admin",b2b_context:{customer_id:"historical_admin"},checkout_attempt:{checked:{...checked,customer_id:"historical_admin"}}});await assert.rejects(()=>validateNativeCheckoutPurchase(f.container,f.cart),/authenticated.*Buyer/i);assert.equal(f.calls.validate.length,0);
});
test("native loader is idempotent and preserves method receiver",async()=>{
  const f=fixture(false);await f.install();const method=f.payment.createPaymentSession;await f.install();assert.equal(f.payment.createPaymentSession,method);await f.payment.createPaymentSession("pc_a",{});assert.equal(f.calls.psp.length,1);
});
test("public native session creation without actor refuses before PSP",async()=>{
  const f=fixture();await f.install();await assert.rejects(f.native,(error:{message?:string})=>/authenticated.*Buyer/i.test(error.message??""));assert.equal(f.calls.psp.length,0);
});
test("prepare persists original receipt before provider; replay cannot create second intent",async()=>{
  const f=fixture();f.state.allowed=true;f.attempts.length=0;f.cart.payment_collection.payment_sessions=[];
  const attempt=await prepareCompanyPaymentAuthorization(f.container,checked,"pp_mock");assert.equal(f.calls.prepare,1);assert.equal(attempt.state,"prepared");assert.equal(f.calls.psp.length,0);assert.deepEqual(attempt.receipts,{"test.policy":{reservation:"original"}});
  await withCheckoutActor(checked,f.container,f.native);assert.equal(attempt.state,"session_bound");assert.equal(f.calls.psp.length,1);
  const input=(f.calls.psp[0]as {input:{context:Record<string,string>}}).input;assert.equal(input.context.idempotency_key,attempt.idempotency_key);
  await assert.rejects(()=>withCheckoutActor(checked,f.container,f.native));assert.equal(f.calls.psp.length,1);assert.equal(f.calls.compensate,0);
});
test("unauthorized Member prepare refuses before receipt and provider",async()=>{
  const f=fixture();f.attempts.length=0;await assert.rejects(()=>prepareCompanyPaymentAuthorization(f.container,checked,"pp_mock"));assert.equal(f.calls.prepare,0);assert.equal(f.calls.psp.length,0);assert.equal(f.attempts.length,0);
});
test("amount mismatch refuses before provider even with prepared receipt",async()=>{
  const f=fixture();f.state.allowed=true;f.serverAttempt.state="prepared";f.serverAttempt.payment_session_id=null;await f.install();await assert.rejects(()=>withCheckoutActor(checked,f.container,()=>f.payment.createPaymentSession("pc_a",{provider_id:"pp_mock",amount:999,currency_code:"eur"})));assert.equal(f.calls.psp.length,0);
});
test("native numeric projection is replaced with the verified raw Cart amount before provider",async()=>{
  for(const amount of ["0.12345678901234567891","123456789012345678.91"]){
    const f=fixture();f.state.allowed=true;f.serverAttempt.state="prepared";f.serverAttempt.payment_session_id=null;
    const raw={value:amount,precision:20};const projected=new BigNumber(amount).numeric;
    f.cart.raw_total=raw;f.cart.total=projected;Object.assign(f.cart.payment_collection,{amount:projected,raw_amount:raw});
    f.serverAttempt.snapshot=paymentCandidate(f.cart);f.serverAttempt.snapshot_fingerprint=paymentFingerprint(f.serverAttempt.snapshot);
    await f.install();await withCheckoutActor(checked,f.container,()=>f.payment.createPaymentSession("pc_a",{provider_id:"pp_mock",amount:projected,currency_code:"eur"}));
    const forwarded=(f.calls.psp[0] as {input:{amount:unknown}}).input.amount;assert.equal(typeof forwarded,"object");assert(MathBN.eq(forwarded as number,raw));
    await f.payment.updatePaymentSession({id:"payses_a",amount:projected,currency_code:"eur",data:{client:{next_action:"verified"}}});
    assert(MathBN.eq((f.calls.updates[0] as {amount:number}).amount,raw));assert.equal(f.calls.prepare,0);assert.equal(f.calls.psp.length,1);
  }
});
test("canonical adapter refuses a real collection mismatch, foreign currency and forged amount",async()=>{
  for(const change of ["collection","currency","amount"]){
    const f=fixture();f.state.allowed=true;f.serverAttempt.state="prepared";f.serverAttempt.payment_session_id=null;
    if(change==="collection")f.cart.payment_collection.raw_amount={value:"99",precision:20};
    f.serverAttempt.snapshot=paymentCandidate(f.cart);f.serverAttempt.snapshot_fingerprint=paymentFingerprint(f.serverAttempt.snapshot);
    await f.install();await assert.rejects(()=>withCheckoutActor(checked,f.container,()=>f.payment.createPaymentSession("pc_a",{provider_id:"pp_mock",amount:change==="amount"?999:100,currency_code:change==="currency"?"usd":"eur"})));
    assert.equal(f.calls.psp.length,0);assert.equal(f.serverAttempt.state,"prepared");assert.equal(f.calls.compensate,0);
  }
});
test("transport ambiguity retains reservation and prevents another provider invocation",async()=>{
  const f=fixture();f.state.allowed=true;f.state.failProvider=true;f.serverAttempt.state="prepared";f.serverAttempt.payment_session_id=null;await assert.rejects(()=>withCheckoutActor(checked,f.container,f.native));assert.equal(f.serverAttempt.state,"reconciliation_required");assert.equal(f.calls.compensate,0);await assert.rejects(()=>withCheckoutActor(checked,f.container,f.native));assert.equal(f.calls.psp.length,1);
});
test("3DS interruption keeps same receipt and permits same-session verified callback",async()=>{
  const f=fixture();f.state.allowed=true;await f.install();await retainPaymentAttempt(f.container,f.serverAttempt.id);assert.equal(f.serverAttempt.state,"session_bound");await f.payment.authorizePaymentSession("payses_a");await validateNativeCheckoutPurchase(f.container,f.cart);assert.equal(f.calls.compensate,0);assert.equal(f.calls.prepare,0);
});
test("native authorize and capture reject policy change before PSP",async()=>{
  for(const name of ["authorize","capture"]){const f=fixture();await f.install();await assert.rejects(()=>name==="authorize"?f.payment.authorizePaymentSession("payses_a"):f.payment.capturePayment({payment_id:"pay_a"}));assert.equal(f.calls.authorize+f.calls.capture,0);assert.equal(f.serverAttempt.state,"reconciliation_required");assert.equal(f.calls.compensate,0);}
});
test("changed Buyer role or candidate never releases the original receipt",async()=>{
  for(const change of ["role","cart"]){const f=fixture();f.state.allowed=true;if(change==="role")f.state.role="admin";else f.cart.items.push({id:"line_a",variant_id:"variant_other",quantity:1,unit_price:100});await assert.rejects(()=>validateNativeCheckoutPurchase(f.container,f.cart),/reconcile/i);assert.equal(f.serverAttempt.state,"reconciliation_required");assert.equal(f.calls.compensate,0);}
});
test("initial receipts commit once without a second prepare, missing provider stays held",async()=>{
  const f=fixture();f.state.allowed=true;f.serverAttempt.receipts={"test.policy":{reservation:"original"}};const hold=await initialPaymentHold(f.container,f.cart);assert.equal(hold?.payment_attempt_id,f.serverAttempt.id);await commitPaymentAttempt(f.container,f.serverAttempt.id,"order_a");assert.equal(f.calls.prepare,0);assert.equal(f.calls.complete.length,1);assert.equal(f.serverAttempt.state,"committed");
  const missing=fixture();missing.serverAttempt.receipts={"removed.plugin":{id:"held"}};await assert.rejects(()=>commitPaymentAttempt(missing.container,missing.serverAttempt.id,"order_a"),/provider.*absent/i);assert.equal(missing.serverAttempt.state,"reconciliation_required");assert.equal(missing.calls.compensate,0);
});
test("financial mutations and deletion are frozen while same-session client data remains possible",async()=>{
  const f=fixture();await assert.rejects(()=>assertPaymentCartMutable(f.container,"cart_a"));await assert.doesNotReject(()=>assertPaymentCartMutable(f.container,"cart_a","payses_a"));f.state.allowed=true;await f.install();await assert.rejects(()=>f.payment.deletePaymentSession("payses_a"));assert.equal(f.calls.compensate,0);
});

test("prepared receipt cannot bypass a policy revoked before provider creation",async()=>{
  const f=fixture();f.serverAttempt.state="prepared";f.serverAttempt.payment_session_id=null;
  await assert.rejects(()=>withCheckoutActor(checked,f.container,f.native));assert.equal(f.calls.psp.length,0);assert.equal(f.serverAttempt.state,"reconciliation_required");assert.equal(f.calls.compensate,0);
});
test("native personal authorize/capture and committed Company settlement retain native paths",async()=>{
  const f=fixture(false);await f.install();await f.payment.authorizePaymentSession("payses_a");await f.payment.capturePayment({payment_id:"pay_a"});assert.equal(f.calls.authorize,1);assert.equal(f.calls.capture,1);
  const committed=fixture();committed.state.existingOrder=true;committed.serverAttempt.state="committed";committed.serverAttempt.order_id="order_a";committed.state.role="admin";await committed.install();await committed.payment.authorizePaymentSession("payses_a");await committed.payment.capturePayment({payment_id:"pay_a"});await committed.payment.deletePaymentSession("payses_a");assert.equal(committed.calls.authorize,1);assert.equal(committed.calls.capture,1);assert.equal(committed.calls.prepare,0);
});
test("commit refuses an unrelated native order without losing its receipt",async()=>{
  const f=fixture();f.serverAttempt.receipts={"test.policy":{reservation:"original"}};await assert.rejects(()=>commitPaymentAttempt(f.container,f.serverAttempt.id,"unrelated_order"),/authorized native cart/i);assert.equal(f.serverAttempt.state,"reconciliation_required");assert.equal(f.calls.complete.length,0);assert.equal(f.calls.compensate,0);
});

test("readonly Cart status exposes binding eligibility without secrets, receipts or mutation",async()=>{
  const f=fixture();f.serverAttempt.receipts={"test.policy":{reservation:"private"}};
  const before=JSON.stringify(f.serverAttempt);const status=await readCompanyPaymentAuthorization(f.container,checked);assert.equal(status.resume_available,true);assert.equal(JSON.stringify(f.serverAttempt),before);assert(!JSON.stringify(status).includes("private"));assert(!JSON.stringify(status).includes("member_a"));
  f.cart.items.push({id:"changed",variant_id:"variant_other",quantity:1});const mismatch=await readCompanyPaymentAuthorization(f.container,checked);assert.equal(mismatch.resume_available,false);assert.equal(f.serverAttempt.state,"session_bound");assert.equal(f.calls.compensate,0);
});

test("financial fingerprint persists native 20-digit raw values before BigNumber JSON rounding",()=>{
  const a=paymentCandidate({id:"cart",total:new BigNumber("0.00000000000000000001"),raw_total:{value:"0.00000000000000000001",precision:20},items:[{id:"line",raw_unit_price:{value:"0.00000000000000000001",precision:20}}]});
  const b=paymentCandidate({id:"cart",total:new BigNumber("0.00000000000000000002"),raw_total:{value:"0.00000000000000000002",precision:20},items:[{id:"line",raw_unit_price:{value:"0.00000000000000000002",precision:20}}]});
  assert.notEqual(paymentFingerprint(a),paymentFingerprint(b));assert.equal(paymentFingerprint(a),paymentFingerprint(JSON.parse(JSON.stringify(a))));assert(JSON.stringify(a).includes("0.00000000000000000001"));
});

test("historical Company order settles without a new attempt or actor inference",async()=>{
  const f=fixture();f.state.existingOrder=true;f.attempts.length=0;await f.install();await f.payment.authorizePaymentSession("payses_a");await f.payment.capturePayment({payment_id:"pay_a"});assert.equal(f.calls.authorize,1);assert.equal(f.calls.capture,1);assert.equal(f.calls.prepare,0);assert.equal(f.calls.validate.length,0);
});
test("crash after attributed order resumes original receipts before settlement despite new policy",async()=>{
  const f=fixture();f.state.existingOrder=true;f.state.role="admin";f.serverAttempt.state="completing";f.serverAttempt.order_id="order_a";f.serverAttempt.receipts={"test.policy":{reservation:"original"}};await f.install();await f.payment.capturePayment({payment_id:"pay_a"});assert.equal(f.serverAttempt.state,"committed");assert.equal(f.calls.prepare,0);assert.equal(f.calls.complete.length,1);assert.equal(f.calls.capture,1);assert.equal(f.calls.compensate,0);
});

test("client provider context cannot bind or poison another server attempt on a personal payment",async()=>{
  const f=fixture(false);f.serverAttempt.state="provider_pending";f.serverAttempt.payment_session_id=null;await f.install();await f.payment.createPaymentSession("pc_a",{provider_id:"pp_mock",amount:100,currency_code:"eur",context:{manta_checkout_attempt_id:f.serverAttempt.id}});assert.equal(f.serverAttempt.state,"provider_pending");assert.equal(f.serverAttempt.payment_session_id,null);
});
test("merchant payment creation for an attributed historical order stays native",async()=>{
  const f=fixture();f.state.existingOrder=true;f.attempts.length=0;await f.install();await f.payment.createPaymentSession("pc_a",{provider_id:"pp_mock",amount:100,currency_code:"eur"});assert.equal(f.calls.psp.length,1);assert.equal(f.calls.prepare,0);
});

test("inactive or foreign Region provider is rejected before any extension reservation",async()=>{
  const f=fixture();f.state.allowed=true;f.attempts.length=0;f.payment.listPaymentProviders=async()=>[];await assert.rejects(()=>prepareCompanyPaymentAuthorization(f.container,checked,"pp_mock"),/disabled/i);assert.equal(f.calls.prepare,0);assert.equal(f.attempts.length,0);assert.equal(f.calls.psp.length,0);
  const foreign=fixture();foreign.state.allowed=true;foreign.attempts.length=0;await assert.rejects(()=>prepareCompanyPaymentAuthorization(foreign.container,checked,"pp_other"),/Region/i);assert.equal(foreign.calls.prepare,0);assert.equal(foreign.attempts.length,0);
});

test("foreign reviewed revision refuses under native payment workflow lock before refresh, hold or PSP",async()=>{
  const f=fixture();f.attempts.length=0;f.state.allowed=true;await assert.rejects(()=>createCompanyCartPaymentWorkflow(f.container).run({input:{...checked,provider_id:"pp_mock",expected_cart_updated_at:"2026-12-12T00:00:00.000Z"}}),(error:{code?:string})=>error.code==="checkout_review_changed");assert.equal(f.calls.prepare,0);assert.equal(f.calls.psp.length,0);assert.equal(f.attempts.length,0);
});
test("reviewed financial candidate changing on refresh requires a new review before admission",()=>{
  const f=fixture();const fingerprint=capturePaymentReview(f.cart,f.cart.updated_at);f.cart.total=101;assert.throws(()=>assertPaymentReview(f.cart,fingerprint),/changed during refresh/i);assert.equal(f.calls.prepare,0);assert.equal(f.calls.psp.length,0);assert.doesNotThrow(()=>assertPaymentReview(f.cart,undefined));
});

test("pre-provider refusal cancels only after proven complete registry cleanup",async()=>{
  const f=fixture();f.state.allowed=true;f.attempts.length=0;f.cart.payment_collection.payment_sessions=[];
  f.core.extensions.register({id:"test.reject",order:100,prepareCheckout:async()=>{throw Error("budget raced");},completeCheckout:async()=>{},compensateCheckout:async()=>{}});
  await assert.rejects(()=>prepareCompanyPaymentAuthorization(f.container,checked,"pp_mock"),/budget raced/);assert.equal(f.attempts[0].state,"canceled");assert.equal(f.calls.held,0);assert.equal(f.calls.compensate,1);assert.equal(f.calls.psp.length,0);await assertPaymentCartMutable(f.container,"cart_a");
});
test("failed cleanup persists partial receipts and retains reconciliation without provider",async()=>{
  const f=fixture();f.state.allowed=true;f.state.failCompensation=true;f.attempts.length=0;f.cart.payment_collection.payment_sessions=[];
  f.core.extensions.register({id:"test.reject",order:100,prepareCheckout:async()=>{throw Error("budget raced");},completeCheckout:async()=>{},compensateCheckout:async()=>{}});
  await assert.rejects(()=>prepareCompanyPaymentAuthorization(f.container,checked,"pp_mock"),/ledger release failed/);assert.equal(f.attempts[0].state,"reconciliation_required");assert.equal(f.calls.held,1);assert.deepEqual(f.attempts[0].receipts,{"test.policy":{reservation:"original"}});assert.equal(f.calls.psp.length,0);
});
test("old preparer failing after successor becomes fundable cannot release its receipt or quota",async()=>{
  const f=fixture();f.state.allowed=true;f.attempts.length=0;f.cart.payment_collection.payment_sessions=[];
  let rejectOld!:(error:Error)=>void,oldReached!:()=>void;const reached=new Promise<void>(resolve=>{oldReached=resolve;});const blocked=new Promise<void>((_resolve,reject)=>{rejectOld=reject;});let invocation=0;
  f.core.extensions.register({id:"test.slow",order:100,prepareCheckout:async()=>{if(++invocation===1){oldReached();await blocked;}},completeCheckout:async()=>{},compensateCheckout:async()=>{}});
  const old=prepareCompanyPaymentAuthorization(f.container,checked,"pp_mock").then(()=>undefined,error=>error);await reached;
  const successor=await prepareCompanyPaymentAuthorization(f.container,checked,"pp_mock");await withCheckoutActor(checked,f.container,f.native);const token=successor.preparation_token;assert.equal(successor.state,"session_bound");
  rejectOld(Error("old worker failed"));assert(await old);assert.equal(successor.state,"session_bound");assert.equal(successor.preparation_token,token);assert.equal(f.calls.held,1);assert.equal(f.calls.compensate,0);assert.equal(f.calls.psp.length,1);assert.deepEqual(successor.receipts,{"test.policy":{reservation:"original"}});
});

test("cleanup evidence is the original server error identity, not serialized client flags",async()=>{
  const f=fixture();f.state.allowed=true;f.attempts.length=0;f.cart.payment_collection.payment_sessions=[];f.core.extensions.register({id:"test.reject",order:100,prepareCheckout:async()=>{throw Error("normal refusal");},completeCheckout:async()=>{},compensateCheckout:async()=>{}});
  const error=await prepareCompanyPaymentAuthorization(f.container,checked,"pp_mock").then(()=>undefined,error=>error);assert(isCompensatedCheckoutPreparation(error));assert.equal(isCompensatedCheckoutPreparation(JSON.parse(JSON.stringify(error))),false);assert.equal(isCompensatedCheckoutPreparation({cleanup_completed:true}),false);
});

function sharedPaymentFixture(){
  const f=fixture();
  f.state.allowed=true;
  f.core.listBuyers=async(filters:Record<string,unknown>={})=>[{id:filters.customer_id==="member_a"?"buyer_a":"buyer_other",company_id:"company_a",customer_id:String(filters.customer_id),active:true,role:"member"}];
  return f;
}

test("another active Company colleague cannot take over or invalidate a valid native payment",async()=>{
  const f=sharedPaymentFixture();
  const before=structuredClone(f.serverAttempt);
  await assert.rejects(()=>withCheckoutActor({...checked,customer_id:"other_colleague"},f.container,()=>validateNativeCheckoutPurchase(f.container,f.cart)),{type:"conflict",code:"payment_actor_conflict"});
  assert.deepEqual(f.serverAttempt,before);
  assert.equal((await readCompanyPaymentAuthorization(f.container,checked)).resume_available,true);
  await withCheckoutActor(checked,f.container,()=>validateNativeCheckoutPurchase(f.container,f.cart));
  assert.equal(f.calls.compensate,0);
  assert.equal(f.calls.psp.length,0);
});

test("a conflicting Company payment request preserves the first payer's session and receipts",async()=>{
  const f=sharedPaymentFixture();
  const other={...checked,customer_id:"other_colleague"};
  const before=structuredClone(f.serverAttempt);
  await assert.rejects(()=>createCompanyCartPaymentWorkflow(f.container).run({input:{...other,provider_id:"pp_mock"}}),{type:"conflict",code:"payment_actor_conflict"});
  await assert.rejects(()=>guardCompanyCartMutation(f.container,{...other,payment_session:{id:"payses_a"}}),{type:"conflict",code:"payment_actor_conflict"});
  assert.deepEqual(f.serverAttempt,before);
  assert.equal((await readCompanyPaymentAuthorization(f.container,other)).resume_available,false);
  assert.equal((await readCompanyPaymentAuthorization(f.container,checked)).resume_available,true);
  const resumed=await prepareCompanyPaymentAuthorization(f.container,checked,"pp_mock");
  assert.equal(resumed.payment_session_id,"payses_a");
  assert.equal(f.calls.psp.length,0);
  assert.equal(f.calls.compensate,0);
});

test("scoped native proxies of one module share the installed guard marker",async()=>{
  const f=fixture(false);await f.install();const method=f.payment.createPaymentSession;const child=f.container.createScope();child.register({[Modules.PAYMENT]:asValue(new Proxy(f.payment,{}))});bootstrapCompanyPaymentAuthorization(child);assert.equal(f.payment.createPaymentSession,method);
});

test("native shallow module views retain a previously wrapped method without double claims",async()=>{
  const f=fixture(false);await f.install();const method=f.payment.createPaymentSession;const child=f.container.createScope();const view={...f.payment};child.register({[Modules.PAYMENT]:asValue(view)});bootstrapCompanyPaymentAuthorization(child);assert.equal(view.createPaymentSession,method);
});

test("rounded native provider amount cannot exceed an exact raw financial authorization",async()=>{
  const f=fixture();f.state.allowed=true;const exact="123456789012345678.91";Object.assign(f.cart,{total:Number(exact),raw_total:{value:exact,precision:20}});f.serverAttempt.snapshot=paymentCandidate(f.cart);f.serverAttempt.snapshot_fingerprint=paymentFingerprint(f.serverAttempt.snapshot);f.serverAttempt.state="prepared";f.serverAttempt.payment_session_id=null;await f.install();await assert.rejects(()=>withCheckoutActor(checked,f.container,()=>f.payment.createPaymentSession("pc_a",{provider_id:"pp_mock",amount:Number(exact),currency_code:"eur"})),/amount.*authorized cart/i);assert.equal(f.calls.psp.length,0);
});

test("same actor frozen-session client data bypasses ordinary edit denial, other mutations stay frozen",async()=>{
  const f=fixture();f.state.allowed=true;f.core.extensions.register({id:"test.frozen",authorizeCompanyAction:async()=>{throw Error("approved candidate is frozen");}});
  await guardCompanyCartMutation(f.container,{...checked,payment_session:{id:"payses_a"}});await assert.rejects(()=>guardCompanyCartMutation(f.container,{...checked}));
});


const providerDataWorkflow=createWorkflow("test-company-provider-data",(input:{company_id:string;cart_id:string;customer_id:string;provider_id:string;data?:Record<string,unknown>})=>new WorkflowResponse(createAuthorizedCompanyPaymentStep(input)));
function readyProviderDataFixture(){const f=fixture();f.state.allowed=true;f.attempts.length=0;f.cart.payment_collection.payment_sessions=[];return f;}
test("request-scoped provider data is visible after root singleton installation and overrides forged buyer data",async()=>{
 const f=readyProviderDataFixture();await f.install();const child=f.container.createScope();const seen:unknown[]=[];
 child.register({[PAYMENT_PROVIDER_DATA]:asValue({prepareProviderData:async(input:unknown)=>{seen.push(input);assert.equal(f.calls.psp.length,0);assert.equal(f.attempts[0].state,"prepared");return {bank_context:{signature:"server-only"}};}})});
 await providerDataWorkflow(child).run({input:{...checked,provider_id:"pp_mock",data:{bank_context:{signature:"forged"},buyer_note:"retained"}}});
 assert.equal(seen.length,1);assert.deepEqual(seen[0],{...checked,provider_id:"pp_mock",payment_collection_id:"pc_a",amount:"100",currency_code:"eur"});
 const native=(f.calls.psp[0]as {input:{data:unknown}}).input.data;assert.deepEqual(native,{bank_context:{signature:"server-only"},buyer_note:"retained"});
 assert.equal(f.attempts[0].state,"session_bound");
 await providerDataWorkflow(child).run({input:{...checked,provider_id:"pp_mock",data:{bank_context:{signature:"different"}}}});assert.equal(seen.length,1);assert.equal(f.calls.psp.length,1);
});
test("provider-data signature failure occurs before claim, retains prepared receipt and retries without a second hold",async()=>{
 const f=readyProviderDataFixture();let fail=true;f.container.register({[PAYMENT_PROVIDER_DATA]:asValue({prepareProviderData:async()=>{if(fail)throw Error("Signing refused");return {signed:"ok"};}})});
 await assert.rejects(()=>providerDataWorkflow(f.container).run({input:{...checked,provider_id:"pp_mock"}}),(error:{message?:string})=>error.message==="Signing refused");
 assert.equal(f.calls.psp.length,0);assert.equal(f.attempts[0].state,"prepared");assert.equal(f.attempts[0].provider_attempted_at??null,null);assert.equal(f.calls.prepare,1);assert.equal(f.calls.compensate,0);
 fail=false;await providerDataWorkflow(f.container).run({input:{...checked,provider_id:"pp_mock"}});assert.equal(f.calls.prepare,1);assert.equal(f.calls.psp.length,1);
});
test("revoked actor and wrong Company cannot invoke optional provider signing or provider",async()=>{
 for(const changed of ["revoked","company"]){const f=readyProviderDataFixture();let signed=0;f.container.register({[PAYMENT_PROVIDER_DATA]:asValue({prepareProviderData:async()=>{signed++;return {};}})});if(changed==="revoked")f.state.active=false;
 await assert.rejects(()=>providerDataWorkflow(f.container).run({input:{...checked,...(changed==="company"?{company_id:"company_foreign"}:{}),provider_id:"pp_mock"}}));assert.equal(signed,0);assert.equal(f.calls.psp.length,0);}
});
test("provider signing receives exact canonical raw money strings without Number conversion",async()=>{
 for(const amount of ["0.12345678901234567891","123456789012345678.91"]){const f=readyProviderDataFixture();const raw={value:amount,precision:20};const projected=new BigNumber(amount).numeric;f.cart.raw_total=raw;f.cart.total=projected;Object.assign(f.cart.payment_collection,{amount:projected,raw_amount:raw});let signedAmount:string|undefined;
 f.container.register({[PAYMENT_PROVIDER_DATA]:asValue({prepareProviderData:async(input:{amount:string})=>{signedAmount=input.amount;return {signed:"exact"};}})});
 // The native workflow's remote-query projection is intentionally rounded as Medusa does.
 const original=f.container.resolve<any>(ContainerRegistrationKeys.REMOTE_QUERY);f.container.register({[ContainerRegistrationKeys.REMOTE_QUERY]:asValue(async(input:any)=>{const rows=await original(input);if(input.entryPoint==="payment_collection")return rows.map((row:any)=>({...row,amount:projected}));return rows;})});
 await providerDataWorkflow(f.container).run({input:{...checked,provider_id:"pp_mock"}});assert.equal(signedAmount,amount);assert(MathBN.eq((f.calls.psp[0]as {input:{amount:number}}).input.amount,raw));}
});
test("missing optional provider-data integration leaves other provider payloads unchanged",async()=>{
 const f=readyProviderDataFixture();const data={customer_note:"native"};await providerDataWorkflow(f.container).run({input:{...checked,provider_id:"pp_mock",data}});assert.deepEqual((f.calls.psp[0]as {input:{data:unknown}}).input.data,data);
});

test("Company payment owns the cart lock once per request and reuses a bound session",async()=>{
  const f=fixture();
  f.state.allowed=true;
  f.serverAttempt.state="prepared";
  f.serverAttempt.payment_session_id=null;
  f.cart.payment_collection.payment_sessions=[];
  // Medusa 2.25 resolves this link before attempting to lock the same cart.
  const query=f.container.resolve<any>(ContainerRegistrationKeys.QUERY);
  const graph=query.graph.bind(query);
  let lookups=0;
  query.graph=async(input:any)=>{
    if(input.entity!=="cart_payment_collection")return graph(input);
    lookups++;
    return {data:[{cart_id:checked.cart_id}]};
  };
  const locks:string[]=[];
  f.container.register({[Modules.LOCKING]:asValue({
    acquire:async(key:string)=>{locks.push("acquire:"+key);},
    release:async(key:string)=>{locks.push("release:"+key);return true;},
  })});
  const activities:Array<{action:string;actor_id:string}>=[];
  Object.assign(f.core,{
    listCartActivities:async()=>[],
    createCartActivities:async(row:{action:string;actor_id:string})=>{activities.push(row);},
  });
  await f.install();
  const pay=()=>createCompanyCartPaymentWorkflow(f.container).run({input:{...checked,provider_id:"pp_mock"}});
  const first=await pay();
  assert.equal(first.result.id,"payses_a");
  assert.equal(activities.length,1);
  assert.equal(activities[0].action,"payment_session_created");
  assert.equal(activities[0].actor_id,checked.customer_id);
  const cycle=["acquire:"+checked.cart_id,"release:"+checked.cart_id];
  assert.equal(lookups,1);
  assert.deepEqual(locks,cycle);
  const resumed=await pay();
  assert.deepEqual(locks,[...cycle,...cycle]);
  assert.equal(resumed.result.id,first.result.id);
  assert.equal(f.calls.psp.length,1);
  assert.equal(activities.length,1);
});
