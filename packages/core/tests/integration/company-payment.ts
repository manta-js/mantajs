import assert from "node:assert/strict";
import { readFileSync,writeFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { Modules,ContainerRegistrationKeys,PaymentActions } from "@medusajs/framework/utils";
import { createPaymentCollectionForCartWorkflow,createPaymentSessionsWorkflow,processPaymentWorkflow } from "@medusajs/medusa/core-flows";
import { prepareCompanyPaymentAuthorization,initialPaymentHold,retainPaymentAttempt,commitPaymentAttempt,assertPaymentCartMutable } from "@mantajs/core/lib/company-payment-authorization";
import { createCompanyCartPaymentWorkflow } from "@mantajs/core/workflows";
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
  svc.extensions.register({id:"qa.payment-policy",authorizeCompanyAction:async(input:any)=>{if(input.action==="cart.prepare")throw Error("approved candidate is frozen for ordinary edits");},authorizeEmployeePlacement:async()=>true,validatePurchase:async(input:any)=>{received.push(input);},prepareCheckout:async()=>{prepared++;return{reservation:"native-server-receipt"};},completeCheckout:async(input:any)=>{committed.push(input);},compensateCheckout:async()=>{compensated++;}});
  const {result:session}=await createCompanyCartPaymentWorkflow(container).run({input:{...checked,provider_id:"pp_system_default"}});
  const attempt=(await svc.listCheckoutAttempts({cart_id:cart.id}))[0];assert(attempt);assert.equal(prepared,1);record("Company_payment_workflow_treats_approved_candidate_as_placement_not_cart_edit");
  const stored=(await svc.listCheckoutAttempts({id:attempt.id}))[0];assert.equal(stored.payment_session_id,session.id);assert.equal(stored.state,"session_bound");assert.equal(stored.actor_customer_id,customers[1].id);record("native_ORM_CAS_prepares_and_binds_one_System_session");
  await validateNativeCheckoutPurchase(container,await getCart(container,cart.id));assert.equal(received.at(-1).actor.id,customers[1].id);assert.notEqual(received.at(-1).actor.id,customers[0].id);record("fresh_native_callback_restores_server_Customer_not_creator");
  await retainPaymentAttempt(container,attempt.id);await validateNativeCheckoutPurchase(container,await getCart(container,cart.id));assert.equal(compensated,0);assert.equal(prepared,1);record("interrupted_completion_retains_original_receipt_for_same_session");
  await assert.rejects(()=>assertPaymentCartMutable(container,cart.id));await assertPaymentCartMutable(container,cart.id,session.id);record("durable_financial_mutation_gate_and_matching_client_data");
  const hold=await initialPaymentHold(container,await getCart(container,cart.id));assert.equal(hold?.payment_attempt_id,attempt.id);
  await processPaymentWorkflow(container).run({input:{action:PaymentActions.AUTHORIZED,data:{session_id:session.id,amount:100}}});
  const {data:orderCarts}=await container.resolve(ContainerRegistrationKeys.QUERY).graph({entity:"order_cart",fields:["order_id","cart_id"],filters:{cart_id:cart.id}});
  assert.equal(orderCarts.length,1,"Native processPayment must complete the original cart without an ALS actor");
  const orderId=orderCarts[0].order_id;const [orderContext]=await svc.listOrderContexts({order_id:orderId});assert.equal(orderContext.placed_by_actor_type,"customer");assert.equal(orderContext.placed_by_actor_id,customers[1].id);assert.equal(orderContext.customer_id,customers[0].id);
  await commitPaymentAttempt(container,attempt.id,orderId);assert.equal(prepared,1);assert.equal(compensated,0);assert.equal(committed.length,1);assert.equal(committed[0].receipt.reservation,"native-server-receipt");record("native_processPayment_completes_and_attributes_actual_Customer_with_original_receipt");
  const personal=await payment.createPaymentCollections({amount:100,currency_code:"eur"});const personalSession=await payment.createPaymentSession(personal.id,{provider_id:"pp_system_default",amount:100,currency_code:"eur"});assert(personalSession.id);record("native_order_only_System_creation_passes_through");
  await svc.updateBuyers({id:buyer.id,role:"admin"});await payment.authorizePaymentSession(session.id,{});record("committed_payment_settlement_preserves_original_authorization_after_role_change");
  const journal=(await db.raw("select name from mikro_orm_migrations order by name")).rows;
  assert(journal.some((row:any)=>row.name.includes("CorePaymentAuthorizationV1")));
  const columns=(await db.raw("select table_name,column_name from information_schema.columns where table_schema='public' and table_name in ('b2b_checkout_attempt','b2b_buyer','b2b_company_invitation')")).rows;
  assert(columns.some((row:any)=>row.table_name==="b2b_buyer"&&row.column_name==="role"));
  writeFileSync(process.env.PAYMENT_RESULT!,JSON.stringify({status:"passed",checks,attempt:{id:attempt.id,key:attempt.idempotency_key,actor_customer_id:stored.actor_customer_id,creator_customer_id:customers[0].id,session_id:session.id},journal,columns,limits:["Native System provider, synthetic policy; no external PSP, HTTP authentication, Approval quota or storefront qualification"]},null,2));
}
