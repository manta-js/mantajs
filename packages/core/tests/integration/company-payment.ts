import assert from "node:assert/strict";
import { readFileSync,writeFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { Modules,ContainerRegistrationKeys } from "@medusajs/framework/utils";
import { createPaymentCollectionForCartWorkflow,createPaymentSessionsWorkflow } from "@medusajs/medusa/core-flows";
import { prepareCompanyPaymentAuthorization,initialPaymentHold,retainPaymentAttempt,commitPaymentAttempt,assertPaymentCartMutable } from "@mantajs/core/lib/company-payment-authorization";
import { withCheckoutActor } from "@mantajs/core/lib/checkout-actor";
import { getCart } from "@mantajs/core/lib/context";
import { validateNativeCheckoutPurchase } from "@mantajs/core/lib/extension-runtime";

/** Real Medusa startup + native services/PG, System provider only; not a PSP or HTTP receipt. */
export default async function({container}:any){
  assert(readFileSync("/proc/self/cgroup","utf8").includes("factory-jobs.slice"));
  const db=container.resolve(ContainerRegistrationKeys.PG_CONNECTION);
  const marker=(await db.raw("select current_database() as database, token from factory_payment_receipt")).rows[0];
  assert.equal(marker.database,process.env.PAYMENT_DATABASE);assert.equal(marker.token,process.env.PAYMENT_MARKER);
  const svc=container.resolve("b2b_core"),payment=container.resolve(Modules.PAYMENT),carts=container.resolve(Modules.CART);
  const checks:string[]=[];const record=(name:string)=>{checks.push(name);writeFileSync(process.env.PAYMENT_RESULT!,JSON.stringify({checks},null,2));};
  const key=randomUUID();const customers=await container.resolve(Modules.CUSTOMER).createCustomers([{email:`creator-${key}@example.test`},{email:`actor-${key}@example.test`}]);
  const company=await svc.createCompanies({name:`Payments ${key}`,slug:`payments-${key}`,currency_code:"eur"});
  const buyer=await svc.createBuyers({company_id:company.id,customer_id:customers[1].id,active:true,role:"employee"});
  const region=await container.resolve(Modules.REGION).createRegions({name:`Payments ${key}`,currency_code:"eur",countries:["fr"]});
  await container.resolve(ContainerRegistrationKeys.LINK).create({[Modules.REGION]:{region_id:region.id},[Modules.PAYMENT]:{payment_provider_id:"pp_system_default"}});
  const cart=await carts.createCarts({currency_code:"eur",region_id:region.id,customer_id:customers[0].id,email:"checkout@example.test",shipping_address:{phone:"0102030405",country_code:"fr"},items:[{title:"Native payment QA",quantity:1,unit_price:100,requires_shipping:false}]});
  await svc.attachCartContext({company_id:company.id,cart_id:cart.id,customer_id:customers[0].id,origin:"store"});
  const {result:collection}=await createPaymentCollectionForCartWorkflow(container).run({input:{cart_id:cart.id}});
  const input={payment_collection_id:collection.id,provider_id:"pp_system_default",customer_id:customers[1].id};
  const count=async()=>Number((await db.raw("select count(*) as count from payment_session where payment_collection_id = ?",[collection.id])).rows[0].count);
  // No direct guard/loader invocation here: actual plugin WorkflowLoader installed it.
  await assert.rejects(()=>createPaymentSessionsWorkflow(container).run({input}));assert.equal(await count(),0);record("native_startup_guards_public_SDK_before_local_session_or_provider");
  const checked={cart_id:cart.id,company_id:company.id,customer_id:customers[1].id};
  await assert.rejects(()=>withCheckoutActor(checked,container,()=>createPaymentSessionsWorkflow(container).run({input})));assert.equal(await count(),0);record("verified_Employee_without_preflight_cannot_create_session");
  await assert.rejects(()=>prepareCompanyPaymentAuthorization(container,checked,"pp_system_default"));assert.equal((await svc.listCheckoutAttempts({cart_id:cart.id})).length,0);record("Core_alone_refuses_Employee_before_receipt_and_provider");
  const received:any[]=[];let prepared=0,compensated=0;const committed:any[]=[];
  svc.extensions.register({id:"qa.payment-policy",authorizeEmployeePlacement:async()=>true,validatePurchase:async(input:any)=>{received.push(input);},prepareCheckout:async()=>{prepared++;return{reservation:"native-server-receipt"};},completeCheckout:async(input:any)=>{committed.push(input);},compensateCheckout:async()=>{compensated++;}});
  const locking=container.resolve(Modules.LOCKING);await locking.acquire(cart.id,{ownerId:key,expire:0});
  let attempt:any;let session:any;
  try{
    attempt=await prepareCompanyPaymentAuthorization(container,checked,"pp_system_default");assert.equal(attempt.state,"prepared");assert.equal(await count(),0);assert.equal(prepared,1);
    ({result:session}=await withCheckoutActor(checked,container,()=>createPaymentSessionsWorkflow(container).run({input})));
  }finally{await locking.release(cart.id,{ownerId:key});}
  const stored=(await svc.listCheckoutAttempts({id:attempt.id}))[0];assert.equal(stored.payment_session_id,session.id);assert.equal(stored.state,"session_bound");assert.equal(stored.actor_customer_id,customers[1].id);record("native_ORM_CAS_prepares_and_binds_one_System_session");
  await validateNativeCheckoutPurchase(container,await getCart(container,cart.id));assert.equal(received.at(-1).actor.id,customers[1].id);assert.notEqual(received.at(-1).actor.id,customers[0].id);record("fresh_native_callback_restores_server_Customer_not_creator");
  await retainPaymentAttempt(container,attempt.id);await validateNativeCheckoutPurchase(container,await getCart(container,cart.id));assert.equal(compensated,0);assert.equal(prepared,1);record("interrupted_completion_retains_original_receipt_for_same_session");
  await assert.rejects(()=>assertPaymentCartMutable(container,cart.id));await assertPaymentCartMutable(container,cart.id,session.id);record("durable_financial_mutation_gate_and_matching_client_data");
  const hold=await initialPaymentHold(container,await getCart(container,cart.id));assert.equal(hold?.payment_attempt_id,attempt.id);
  const order=await container.resolve(Modules.ORDER).createOrders({currency_code:"eur",customer_id:customers[0].id,items:[{title:"QA order",quantity:1,unit_price:100}]});
  await container.resolve(ContainerRegistrationKeys.LINK).create({[Modules.ORDER]:{order_id:order.id},[Modules.CART]:{cart_id:cart.id}});
  await commitPaymentAttempt(container,attempt.id,order.id);await commitPaymentAttempt(container,attempt.id,order.id);assert.equal(prepared,1);assert.equal(compensated,0);assert.equal(committed.length,1);assert.equal(committed[0].receipt.reservation,"native-server-receipt");record("original_receipt_commits_idempotent_order_key_without_reprepare");
  const personal=await payment.createPaymentCollections({amount:100,currency_code:"eur"});const personalSession=await payment.createPaymentSession(personal.id,{provider_id:"pp_system_default",amount:100,currency_code:"eur"});assert(personalSession.id);record("native_order_only_System_creation_passes_through");
  await svc.updateBuyers({id:buyer.id,role:"admin"});await payment.authorizePaymentSession(session.id,{});record("committed_payment_settlement_preserves_original_authorization_after_role_change");
  const journal=(await db.raw("select name from mikro_orm_migrations order by name")).rows;
  assert(journal.some((row:any)=>row.name.includes("CorePaymentAuthorizationV1")));
  const columns=(await db.raw("select table_name,column_name from information_schema.columns where table_schema='public' and table_name in ('b2b_checkout_attempt','b2b_buyer','b2b_company_invitation')")).rows;
  assert(columns.some((row:any)=>row.table_name==="b2b_buyer"&&row.column_name==="role"));
  writeFileSync(process.env.PAYMENT_RESULT!,JSON.stringify({status:"passed",checks,attempt:{id:attempt.id,key:attempt.idempotency_key,actor_customer_id:stored.actor_customer_id,creator_customer_id:customers[0].id,session_id:session.id},journal,columns,limits:["Native System provider, synthetic policy; no external PSP, HTTP authentication, Approval quota or storefront qualification","Commit helper exercised against a real order; native processPayment full order orchestration remains separate"]},null,2));
}
