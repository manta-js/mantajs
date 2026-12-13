import assert from "node:assert/strict";
import { asValue } from "@medusajs/framework/awilix";
import { readFileSync,writeFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { BigNumber,MathBN,Modules,ContainerRegistrationKeys,PaymentActions } from "@medusajs/framework/utils";
import { createPaymentCollectionForCartWorkflow,createPaymentSessionsWorkflow,processPaymentWorkflow } from "@medusajs/medusa/core-flows";
import { paymentCandidate,paymentFingerprint } from "@mantajs/core/lib/company-payment-snapshot";
import { prepareCompanyPaymentAuthorization,initialPaymentHold,retainPaymentAttempt,commitPaymentAttempt,assertPaymentCartMutable } from "@mantajs/core/lib/company-payment-authorization";
import { updateCompanyPaymentSessionWorkflow,createCompanyCartPaymentWorkflow,completeCompanyCartWorkflow } from "@mantajs/core/workflows";
import { withCheckoutActor } from "@mantajs/core/lib/checkout-actor";
import { getCart,requireCompany } from "@mantajs/core/lib/context";
import { bankTransferExtension } from "@mantajs/bank-transfer/lib/extension";
import { recordBankReceipt } from "@mantajs/bank-transfer/lib/receipts";
import { bankService,bankSnapshotSchema,saveBankSettings } from "@mantajs/bank-transfer/lib/bank-transfer";
import { validateNativeCheckoutPurchase } from "@mantajs/core/lib/extension-runtime";

/** Real Medusa startup + native services/PG, System and exact historical Bank providers; not an external PSP or HTTP receipt. */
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
  svc.extensions.register({id:"qa.payment-policy",authorizeCompanyAction:async(input:any)=>{if(input.action==="cart.prepare")throw Error("approved candidate is frozen for ordinary edits");},authorizeEmployeePlacement:async()=>true,validatePurchase:async(input:any)=>{received.push(input);},prepareCheckout:async(input:any,context:any)=>{prepared++;const observed=await getCart(context.container,input.cart_id);const raw=new BigNumber(observed.raw_total);return{reservation:"native-server-receipt",observed_raw_total:String(raw.raw?.value??raw.numeric)};},completeCheckout:async(input:any)=>{committed.push(input);},compensateCheckout:async()=>{compensated++;}});
  const {result:session}=await createCompanyCartPaymentWorkflow(container).run({input:{...checked,provider_id:"pp_system_default"}});
  const attempt=(await svc.listCheckoutAttempts({cart_id:cart.id}))[0];assert(attempt);assert.equal(prepared,1);record("Company_payment_workflow_treats_approved_candidate_as_placement_not_cart_edit");
  const stored=(await svc.listCheckoutAttempts({id:attempt.id}))[0];assert.equal(stored.payment_session_id,session.id);assert.equal(stored.state,"session_bound");assert.equal(stored.actor_customer_id,customers[1].id);record("native_ORM_CAS_prepares_and_binds_one_System_session");
  await updateCompanyPaymentSessionWorkflow(container).run({input:{...checked,payment_session_id:session.id,client_data:{next_action:"synthetic-3ds"}}});assert.equal(prepared,1);assert.equal(compensated,0);record("same_session_verified_Buyer_client_data_update_preserves_frozen_approved_candidate");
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
  // Persist the exact state of a crash after order attribution and before
  // receipt commit, then drive the actual native processPayment recovery path.
  await svc.updateBuyers({id:buyer.id,role:"employee"});
  const crashCart=await carts.createCarts({currency_code:"eur",region_id:region.id,customer_id:customers[0].id,email:"checkout@example.test",shipping_address:{phone:"0102030405",country_code:"fr"},items:[{title:"Crash window",quantity:1,unit_price:100,requires_shipping:false}]});
  await svc.attachCartContext({company_id:company.id,cart_id:crashCart.id,customer_id:customers[0].id,origin:"store"});
  const {result:crashSession}=await createCompanyCartPaymentWorkflow(container).run({input:{...checked,cart_id:crashCart.id,provider_id:"pp_system_default"}});
  const [crashAttempt]=await svc.listCheckoutAttempts({cart_id:crashCart.id});await payment.authorizePaymentSession(crashSession.id,{});
  const crashOrder=await container.resolve(Modules.ORDER).createOrders({currency_code:"eur",customer_id:customers[0].id,items:[{title:"Crash window",quantity:1,unit_price:100,requires_shipping:false}]});
  await container.resolve(ContainerRegistrationKeys.LINK).create([{[Modules.ORDER]:{order_id:crashOrder.id},[Modules.CART]:{cart_id:crashCart.id}},{[Modules.ORDER]:{order_id:crashOrder.id},[Modules.PAYMENT]:{payment_collection_id:crashAttempt.payment_collection_id}}]);
  await svc.attachOrderContext({order_id:crashOrder.id,company_id:company.id,customer_id:customers[0].id,origin:"store",placed_by_actor_type:"customer",placed_by_actor_id:customers[1].id,snapshot_version:1,placement_id:crashAttempt.placement_id,snapshot:{company:{id:company.id,name:company.name,slug:company.slug,currency_code:"eur"}}});
  assert(await svc.bindCheckoutAttemptOrder(crashAttempt.id,crashOrder.id));await svc.updateBuyers({id:buyer.id,role:"admin"});
  await processPaymentWorkflow(container).run({input:{action:PaymentActions.SUCCESSFUL,data:{session_id:crashSession.id,amount:100}}});
  const [recovered]=await svc.listCheckoutAttempts({id:crashAttempt.id});assert.equal(recovered.state,"committed");assert.equal(recovered.order_id,crashOrder.id);assert.equal(prepared,2);assert.equal(compensated,0);assert.equal(committed.length,2);record("native_crash_checkpoint_after_Order_before_receipt_commit_recovers_original_authorization");
  const reviewChannel=await container.resolve(Modules.SALES_CHANNEL).createSalesChannels({name:`Review ${key}`});
  const reviewedCart=await carts.createCarts({currency_code:"eur",region_id:region.id,sales_channel_id:reviewChannel.id,customer_id:customers[0].id,email:"checkout@example.test",shipping_address:{phone:"0102030405",country_code:"fr"},items:[{title:"Reviewed amount",quantity:1,unit_price:100,requires_shipping:false}]});
  await carts.addShippingMethods(reviewedCart.id,[{name:"Previously available delivery",amount:10,shipping_option_id:"so_factory_removed"}]);
  await svc.attachCartContext({company_id:company.id,cart_id:reviewedCart.id,customer_id:customers[0].id,origin:"store"});
  const beforeReview=await getCart(container,reviewedCart.id);const preparationCount=prepared;
  await assert.rejects(()=>createCompanyCartPaymentWorkflow(container).run({input:{...checked,cart_id:reviewedCart.id,provider_id:"pp_system_default",expected_cart_updated_at:"2000-01-01T00:00:00.000Z"}}));
  assert.equal((await svc.listCheckoutAttempts({cart_id:reviewedCart.id})).length,0);assert.equal(prepared,preparationCount);record("foreign_review_revision_refuses_before_refresh_receipt_or_provider");
  assert(MathBN.eq(beforeReview.shipping_total,10));
  await assert.rejects(()=>createCompanyCartPaymentWorkflow(container).run({input:{...checked,cart_id:reviewedCart.id,provider_id:"pp_system_default",expected_cart_updated_at:new Date(beforeReview.updated_at).toISOString()}}),(error:{code?:string})=>error.code==="checkout_review_changed");
  assert.equal((await svc.listCheckoutAttempts({cart_id:reviewedCart.id})).length,0);assert.equal(prepared,preparationCount);record("native_refresh_unavailable_delivery_financial_drift_refuses_before_receipt_or_provider");
  // Historical Company Bank order deliberately has no Core attempt. Its native
  // session is created before seeding the historical Company association.
  await container.resolve(ContainerRegistrationKeys.LINK).create({[Modules.REGION]:{region_id:region.id},[Modules.PAYMENT]:{payment_provider_id:"pp_bank-transfer_qa"}});
  const oldCart=await carts.createCarts({currency_code:"eur",region_id:region.id,customer_id:customers[0].id,email:"checkout@example.test",shipping_address:{phone:"0102030405",country_code:"fr"},items:[{title:"Historical Bank",quantity:1,unit_price:100,requires_shipping:false}]});
  const {result:oldCollection}=await createPaymentCollectionForCartWorkflow(container).run({input:{cart_id:oldCart.id}});
  const {result:bankSession}=await createPaymentSessionsWorkflow(container).run({input:{payment_collection_id:oldCollection.id,provider_id:"pp_bank-transfer_qa",customer_id:customers[0].id}});
  const oldOrder=await container.resolve(Modules.ORDER).createOrders({currency_code:"eur",customer_id:customers[0].id,items:[{title:"Historical Bank",quantity:1,unit_price:100,requires_shipping:false}]});
  await container.resolve(ContainerRegistrationKeys.LINK).create([{[Modules.ORDER]:{order_id:oldOrder.id},[Modules.CART]:{cart_id:oldCart.id}},{[Modules.ORDER]:{order_id:oldOrder.id},[Modules.PAYMENT]:{payment_collection_id:oldCollection.id}}]);
  await svc.attachCartContext({company_id:company.id,cart_id:oldCart.id,customer_id:customers[0].id,origin:"store"});
  await svc.attachOrderContext({order_id:oldOrder.id,company_id:company.id,customer_id:customers[0].id,origin:"store",placed_by_actor_type:"system",placed_by_actor_id:null,snapshot_version:1,snapshot:{company:{id:company.id,name:company.name,slug:company.slug,currency_code:"eur"}}});
  await bankService(container).createBankTransferSubmissions({order_id:oldOrder.id,customer_id:customers[0].id,settings:bankSnapshotSchema.parse({enabled:true,instructions:"Factory receiving instructions",proof_required:false,acceptance:"customer",release:"funds"}),status:"pending",committed:true,accepted_at:new Date()});
  assert.equal((await svc.listCheckoutAttempts({cart_id:oldCart.id})).length,0);assert.equal(await payment.authorizePaymentSession(bankSession.id,{}),null);
  const merchant=await container.resolve(Modules.USER).createUsers({email:`merchant-${key}@example.test`});
  await saveBankSettings(container,{enabled:true,instructions:"Factory receiving instructions",proof_required:false},merchant.id);
  const receipt=await recordBankReceipt(container,{order_id:oldOrder.id,actor_id:merchant.id,amount:100,reference:"Factory historical funds received",idempotency_key:key});assert.equal(receipt.receipt.status,"recorded");assert.equal((await svc.listCheckoutAttempts({cart_id:oldCart.id})).length,0);record("exact_historical_Bank_pending_authorization_and_native_merchant_receipt_without_CheckoutAttempt");
  const preciseAmount="123456789012345678.91";
  const preciseCart=await carts.createCarts({currency_code:"eur",region_id:region.id,customer_id:customers[0].id,email:"checkout@example.test",shipping_address:{phone:"0102030405",country_code:"fr"},items:[{title:"Native20digits",quantity:1,unit_price:preciseAmount,requires_shipping:false}]});
  await svc.attachCartContext({company_id:company.id,cart_id:preciseCart.id,customer_id:customers[0].id,origin:"store"});
  await createPaymentCollectionForCartWorkflow(container).run({input:{cart_id:preciseCart.id}});
  const preciseRead=await getCart(container,preciseCart.id);assert(MathBN.eq(preciseRead.raw_total,preciseAmount));assert(MathBN.eq(preciseRead.items[0].raw_unit_price,preciseAmount));
  const preciseSnapshot=paymentCandidate(preciseRead);assert(JSON.stringify(preciseSnapshot).includes(preciseAmount));assert.equal(paymentFingerprint(preciseSnapshot),paymentFingerprint(JSON.parse(JSON.stringify(preciseSnapshot))));
  await container.resolve(Modules.LOCKING).acquire(preciseCart.id,{ownerId:key,expire:0});let preciseAttempt:any;
  try{preciseAttempt=await prepareCompanyPaymentAuthorization(container,{...checked,cart_id:preciseCart.id},"pp_system_default");}finally{await container.resolve(Modules.LOCKING).release(preciseCart.id,{ownerId:key});}
  const persistedPrecision=(await svc.listCheckoutAttempts({id:preciseAttempt.id}))[0];assert.equal(paymentFingerprint(persistedPrecision.snapshot),persistedPrecision.snapshot_fingerprint);assert(JSON.stringify(persistedPrecision.snapshot).includes(preciseAmount));assert(MathBN.eq(persistedPrecision.receipts["qa.payment-policy"].observed_raw_total,preciseAmount));
  const precisionSql=(await db.raw("select snapshot::text as snapshot,receipts::text as receipts from b2b_checkout_attempt where id = ?",[preciseAttempt.id])).rows[0];assert(precisionSql.snapshot.includes(preciseAmount));assert(precisionSql.receipts.includes(preciseAmount));record("real_native_20digit_Cart_raw_graph_snapshot_JSON_and_authorization_receipt_preserve_exact_money");
  if(process.env.PAYMENT_BANK_SELECTION==="new"){
    container.register({bankTransferAccess:asValue({assertResourceAccess:async(input:any)=>{
      const bindings=input.resource_type==="cart"?await svc.listCartContexts({cart_id:input.resource_id}):await svc.listOrderContexts({order_id:input.resource_id});
      assert.equal(bindings.length,1);await requireCompany(container,bindings[0].company_id,input.customer_id);
    }})});
    svc.extensions.register(bankTransferExtension);
    const selectedCart=await carts.createCarts({currency_code:"eur",region_id:region.id,customer_id:customers[0].id,email:"checkout@example.test",shipping_address:{phone:"0102030405",country_code:"fr"},items:[{title:"Company Bank preflight",quantity:1,unit_price:100,requires_shipping:false}]});
    await svc.attachCartContext({company_id:company.id,cart_id:selectedCart.id,customer_id:customers[0].id,origin:"store"});
    const originalCreate=payment.createPaymentSession;let bankPreparedBeforeProvider=0;
    payment.createPaymentSession=async function(collectionId:string,input:any,...context:any[]){
      if(input.provider_id==="pp_bank-transfer_qa"){
        const [preflight]=await svc.listCheckoutAttempts({cart_id:selectedCart.id});assert.equal(preflight.state,"prepared");assert(preflight.receipts["bank-transfer"]);
        const [bankPreflight]=await bankService(container).listBankTransferCheckouts({request_key:`bank-transfer:${preflight.idempotency_key}`});assert.equal(bankPreflight.status,"prepared");assert(bankPreflight.payment_selection);assert.equal(bankPreflight.payment_selection.payment_collection_id,collectionId);assert.equal(bankPreflight.payment_selection.provider_id,"pp_bank-transfer_qa");
        assert.equal(Number((await db.raw("select count(*) as count from payment_session where payment_collection_id = ?",[collectionId])).rows[0].count),0);bankPreparedBeforeProvider++;
      }
      return originalCreate.call(this,collectionId,input,...context);
    };
    let selectedSession:any;
    try{({result:selectedSession}=await createCompanyCartPaymentWorkflow(container).run({input:{...checked,cart_id:selectedCart.id,provider_id:"pp_bank-transfer_qa"}}));}finally{payment.createPaymentSession=originalCreate;}
    assert.equal(bankPreparedBeforeProvider,1);const [selectedAttempt]=await svc.listCheckoutAttempts({cart_id:selectedCart.id});const originalReceipt=selectedAttempt.receipts["bank-transfer"];assert(originalReceipt);record("new_Bank1_0_2_receipt_and_intent_persist_before_native_provider_creation");
    const {result:selectedOrder}=await completeCompanyCartWorkflow(container).run({input:{...checked,cart_id:selectedCart.id}});
    const [finishedAttempt]=await svc.listCheckoutAttempts({id:selectedAttempt.id});assert.equal(finishedAttempt.state,"committed");assert.equal(finishedAttempt.order_id,selectedOrder.order_id);assert.deepEqual(finishedAttempt.receipts["bank-transfer"],originalReceipt);
    const [finishedBank]=await bankService(container).listBankTransferCheckouts({request_key:originalReceipt.request_key});assert.equal(finishedBank.status,"completed");assert.equal(finishedBank.order_id,selectedOrder.order_id);assert.equal(finishedBank.generation,originalReceipt.generation);
    const [selectedContext]=await svc.listOrderContexts({order_id:selectedOrder.order_id});assert.equal(selectedContext.placed_by_actor_id,customers[1].id);assert.equal(selectedContext.customer_id,customers[0].id);
    const bankReceipt=await recordBankReceipt(container,{order_id:selectedOrder.order_id,actor_id:merchant.id,amount:100,reference:"Factory Company Bank funds",idempotency_key:`${key}-new`});assert.equal(bankReceipt.receipt.status,"recorded");record("new_Company_Bank_complete_commits_initial_receipt_and_preserves_native_merchant_settlement");
  }
  const journal=(await db.raw("select name from mikro_orm_migrations order by name")).rows;
  assert(journal.some((row:any)=>row.name.includes("CorePaymentAuthorizationV1")));
  const columns=(await db.raw("select table_name,column_name from information_schema.columns where table_schema='public' and table_name in ('b2b_checkout_attempt','b2b_buyer','b2b_company_invitation')")).rows;
  assert(columns.some((row:any)=>row.table_name==="b2b_buyer"&&row.column_name==="role"));
  writeFileSync(process.env.PAYMENT_RESULT!,JSON.stringify({status:"passed",checks,attempt:{id:attempt.id,key:attempt.idempotency_key,actor_customer_id:stored.actor_customer_id,creator_customer_id:customers[0].id,session_id:session.id},journal,columns,limits:["Native System and historical Bank providers, synthetic policy; no external PSP, HTTP authentication, Approval quota or storefront qualification","Crash checkpoint seeded through real native Order/link/Core services; not a killed PSP process"]},null,2));
}
