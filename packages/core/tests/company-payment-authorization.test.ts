import "reflect-metadata";
import assert from "node:assert/strict";
import test from "node:test";
import { asValue } from "@medusajs/framework/awilix";
import { ContainerRegistrationKeys, Modules, createMedusaContainer } from "@medusajs/framework/utils";
import { createPaymentSessionsWorkflow } from "@medusajs/medusa/core-flows";
import { B2BExtensionRegistry } from "../src/extensions";
import { withCheckoutActor } from "../src/lib/checkout-actor";
import { paymentCandidate,paymentFingerprint } from "../src/lib/company-payment-snapshot";
import { validateNativeCheckoutPurchase } from "../src/lib/extension-runtime";

const checked = {company_id:"company_a",cart_id:"cart_a",customer_id:"employee_a"};
function fixture(company = true) {
  const calls = {psp: [] as unknown[], validate: [] as any[]};
  const cart = {id:"cart_a",customer_id:"historical_admin",currency_code:"eur",total:100,items:[],metadata:{},payment_collection:{id:"pc_a",payment_sessions:[{id:"payses_a",provider_id:"pp_mock",status:"pending"}]}};
  const registry = new B2BExtensionRegistry().register({id:"test.policy",authorizeEmployeePlacement:async()=>false,validatePurchase:async input=>{calls.validate.push(input);}});
  const serverAttempt: import("../src/lib/company-payment-authorization").PaymentAttempt = {placement_id:"placement_a",buyer_id:"buyer_a",order_id:null,provider_attempted_at:null,id:"attempt_a",state:"session_bound",cart_id:cart.id,company_id:"company_a",actor_customer_id:"employee_a",payment_collection_id:"pc_a",payment_session_id:"payses_a",provider_id:"pp_mock",idempotency_key:"manta-checkout:cart_a:placement_a",snapshot:paymentCandidate(cart),snapshot_fingerprint:paymentFingerprint(paymentCandidate(cart)),authority_fingerprint:paymentFingerprint({customer_id:"employee_a",buyer_id:"buyer_a",role:"employee",active:true,company_id:"company_a",status:"active",currency_code:"eur"}),receipts:{}};
  const core = {
    extensions:registry,
    retrieveCompany:async()=>({id:"company_a",status:"active",currency_code:"eur"}),
    listBuyers:async()=>[{id:"buyer_a",company_id:"company_a",customer_id:"employee_a",active:true,role:"employee"}],
    listCartContexts:async()=>company?[{cart_id:"cart_a",company_id:"company_a",customer_id:"historical_admin"}]:[],
    listCheckoutAttempts:async()=>[serverAttempt],
  };
  const container=createMedusaContainer();
  container.register({
    b2b_core:asValue(core),
    [Modules.CUSTOMER]:asValue({retrieveCustomer:async(id:string)=>({id})}),
    [ContainerRegistrationKeys.QUERY]:asValue({graph:async({entity}:any)=>({data:entity==="cart"?[cart]:entity==="payment_collection"?[{id:"pc_a",cart:{id:cart.id,region_id:"reg_a"}}]:entity==="region"?[{id:"reg_a",payment_providers:[{id:"pp_mock"}]}]:[]})}),
    [ContainerRegistrationKeys.REMOTE_QUERY]:asValue(async({entryPoint}:any)=>entryPoint==="payment_collection"?[{id:"pc_a",amount:100,currency_code:"eur",payment_sessions:[]}]:entryPoint==="customer"?[{id:"employee_a",email:"buyer@example.test",addresses:[],account_holders:[{id:"holder_a",provider_id:"pp_mock"}]}]:[]),
    [Modules.PAYMENT]:asValue({
      createAccountHolder:async()=>({id:"holder_a",provider_id:"pp_mock"}),
      createPaymentSession:async(id:string,input:unknown)=>{calls.psp.push({id,input});return{id:"payses_a",data:{client_secret:"synthetic_secret"},status:"pending"};},
      deletePaymentSession:async()=>{},
    }),
    logger:asValue({info(){},warn(){},error(){},debug(){}}),
  });
  return {container,cart,core,calls,serverAttempt};
}

test("verified Employee cannot obtain a PSP session before placement authorization",async()=>{
  const f=fixture();f.core.listCheckoutAttempts=async()=>[];f.cart.payment_collection.payment_sessions=[];
  const outcome=await withCheckoutActor(checked,f.container,()=>createPaymentSessionsWorkflow(f.container).run({input:{payment_collection_id:"pc_a",provider_id:"pp_mock",customer_id:"employee_a"}})).then(result=>({result}),error=>({error}));
  assert.equal(f.calls.psp.length,0,"PSP createPaymentSession was reached before Company placement authorization");
  assert.ok("error" in outcome,"The unauthorized placement must refuse before returning a client secret");
});

test("native personal session creation stays available",async()=>{
  const f=fixture(false);
  const {result}=await createPaymentSessionsWorkflow(f.container).run({input:{payment_collection_id:"pc_a",provider_id:"pp_mock",customer_id:"employee_a"}});
  assert.equal(f.calls.psp.length,1);assert.equal(result.id,"payses_a");
});

test("callback restores the verified server attempt actor, never the cart creator",async()=>{
  const f=fixture();
  f.core.extensions=new B2BExtensionRegistry().register({id:"test.policy",authorizeEmployeePlacement:async()=>true,validatePurchase:async input=>{f.calls.validate.push(input);}});
  await assert.doesNotReject(()=>validateNativeCheckoutPurchase(f.container,f.cart));
  assert.equal(f.calls.validate[0].actor.id,"employee_a");
  assert.equal(f.calls.validate[0].customer_id,"employee_a");
  assert.notEqual(f.calls.validate[0].actor.id,f.cart.customer_id);
});

test("a callback without a durable server attempt still refuses forged client actor metadata",async()=>{
  const f=fixture();f.core.listCheckoutAttempts=async()=>[];
  Object.assign(f.cart.metadata,{checkout_actor:"historical_admin",b2b_context:{customer_id:"historical_admin"},checkout_attempt:{checked:{...checked,customer_id:"historical_admin"}}});
  await assert.rejects(()=>validateNativeCheckoutPurchase(f.container,f.cart),/authenticated.*Buyer/i);
  assert.equal(f.calls.validate.length,0);
});
