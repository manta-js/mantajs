import assert from "node:assert/strict";
import { readFileSync,writeFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { BigNumber,MathBN,Modules,ContainerRegistrationKeys } from "@medusajs/framework/utils";
import { createPaymentCollectionForCartWorkflow,createPaymentSessionsWorkflow } from "@medusajs/medusa/core-flows";
import { createCompanyCartPaymentWorkflow,refreshCompanyCartWorkflow,updateCompanyPaymentSessionWorkflow } from "@mantajs/core/workflows";
import { prepareCompanyPaymentAuthorization } from "@mantajs/core/lib/company-payment-authorization";
import { withCheckoutActor } from "@mantajs/core/lib/checkout-actor";
import { getCart } from "@mantajs/core/lib/context";

/** Actual Medusa services/workflows/PG. Requires the native precision provider
 * above in addition to System; no external PSP or HTTP qualification. */
export default async function({container}:any){
  assert(readFileSync("/proc/self/cgroup","utf8").includes("factory-jobs.slice"));
  const db=container.resolve(ContainerRegistrationKeys.PG_CONNECTION);
  const marker=(await db.raw("select current_database() as database,token from factory_payment_receipt")).rows[0];
  assert.equal(marker.database,process.env.PAYMENT_DATABASE);assert.equal(marker.token,process.env.PAYMENT_MARKER);
  const svc=container.resolve("b2b_core"),carts=container.resolve(Modules.CART),payment=container.resolve(Modules.PAYMENT);
  const key=randomUUID(),results:any[]=[];const raw=(value:any)=>String(new BigNumber(value).raw.value);
  const save=()=>writeFileSync(process.env.PAYMENT_RESULT!,JSON.stringify({results},null,2));
  const customer=await container.resolve(Modules.CUSTOMER).createCustomers({email:`precision-${key}@example.test`});
  const company=await svc.createCompanies({name:`Precision ${key}`,slug:`precision-${key}`,currency_code:"eur"});
  await svc.createBuyers({company_id:company.id,customer_id:customer.id,active:true,role:"admin"});
  const region=await container.resolve(Modules.REGION).createRegions({name:`Precision ${key}`,currency_code:"eur",countries:["fr"]});
  for(const provider of ["pp_system_default","pp_precision_qa"])await container.resolve(ContainerRegistrationKeys.LINK).create({[Modules.REGION]:{region_id:region.id},[Modules.PAYMENT]:{payment_provider_id:provider}});
  let prepares=0;
  svc.extensions.register({id:"qa.precision-receipt",prepareCheckout:async()=>{prepares++;return{generation:prepares};},completeCheckout:async()=>{},compensateCheckout:async()=>{throw Error("No compensation is expected in precision fixture");}});
  async function makeCart(amount:string){
    const cart=await carts.createCarts({currency_code:"eur",region_id:region.id,customer_id:customer.id,email:customer.email,shipping_address:{phone:"0102030405",country_code:"fr"},items:[{title:"Precision fixture",quantity:1,unit_price:amount,requires_shipping:false}]});
    await svc.attachCartContext({company_id:company.id,cart_id:cart.id,customer_id:customer.id,origin:"store"});
    const actor={company_id:company.id,customer_id:customer.id,cart_id:cart.id};
    await refreshCompanyCartWorkflow(container).run({input:{...actor,force_tax_calculation:true}});
    assert(MathBN.eq((await getCart(container,cart.id)).raw_total,amount));return actor;
  }
  for(const provider of ["pp_system_default","pp_precision_qa"]){
    for(const precreated of [false,true])for(const amount of ["100","0.12345678901234567891","123456789012345678.91"]){
      const actor=await makeCart(amount),before=prepares;
      const row:any={provider,precreated,amount,cart_id:actor.cart_id};results.push(row);save();
      if(precreated)await createPaymentCollectionForCartWorkflow(container).run({input:{cart_id:actor.cart_id}});
      try{
        const {result:session}=await createCompanyCartPaymentWorkflow(container).run({input:{...actor,provider_id:provider}});
        assert(session?.id,"The fresh gateway must return an actual native session");row.session_id=session.id;
        let current=await getCart(container,actor.cart_id);assert(MathBN.eq(current.raw_total,amount));assert(MathBN.eq(current.payment_collection.raw_amount,amount));
        const persisted=await payment.retrievePaymentSession(session.id);assert(MathBN.eq(persisted.raw_amount,amount));
        if(provider==="pp_precision_qa")assert.equal(persisted.data.observed_amount,amount);
        const [attempt]=await svc.listCheckoutAttempts({cart_id:actor.cart_id});assert.equal(attempt.state,"session_bound");assert.equal(prepares,before+1);
        const original=JSON.stringify(attempt.receipts);
        await updateCompanyPaymentSessionWorkflow(container).run({input:{...actor,payment_session_id:session.id,client_data:{next_action:"owned-precision-probe"}}});
        const updated=await payment.retrievePaymentSession(session.id);assert(MathBN.eq(updated.raw_amount,amount));
        if(provider==="pp_precision_qa")assert.equal(updated.data.observed_amount,amount);
        const {result:replayed}=await createCompanyCartPaymentWorkflow(container).run({input:{...actor,provider_id:provider}});assert.equal(replayed.id,session.id);assert.equal(prepares,before+1);
        const [after]=await svc.listCheckoutAttempts({id:attempt.id});assert.equal(JSON.stringify(after.receipts),original);
        current=await getCart(container,actor.cart_id);assert.equal(current.payment_collection.payment_sessions.length,1);
        row.raw_amount=raw(updated.raw_amount);row.provider_observed=updated.data.observed_amount??null;row.replay_same_session=true;row.prepare_count=prepares-before;save();
      }catch(error:any){row.error=error.message;save();throw error;}
    }
  }
  // Authoritative server preflight; forged amount/currency/foreign collection
  // must not invoke even the native provider or create a session.
  const actor=await makeCart("0.12345678901234567891");
  const {result:collection}=await createPaymentCollectionForCartWorkflow(container).run({input:{cart_id:actor.cart_id}});
  await container.resolve(Modules.LOCKING).acquire(actor.cart_id,{ownerId:key,expire:0});
  try{await prepareCompanyPaymentAuthorization(container,actor,"pp_precision_qa");}finally{await container.resolve(Modules.LOCKING).release(actor.cart_id,{ownerId:key});}
  const other=await makeCart("100");const {result:foreign}=await createPaymentCollectionForCartWorkflow(container).run({input:{cart_id:other.cart_id}});
  const before=prepares;
  for(const data of [{collection:collection.id,amount:999,currency_code:"eur"},{collection:collection.id,amount:0.12345678901234568,currency_code:"usd"},{collection:foreign.id,amount:100,currency_code:"eur"}]){
    await assert.rejects(()=>withCheckoutActor(actor,container,()=>payment.createPaymentSession(data.collection,{provider_id:"pp_precision_qa",amount:data.amount,currency_code:data.currency_code,data:{}})));
  }
  assert.equal(Number((await db.raw("select count(*) as count from payment_session where payment_collection_id in (?,?)",[collection.id,foreign.id])).rows[0].count),0);
  assert.equal(prepares,before);
  const {result:valid}=await withCheckoutActor(actor,container,()=>createPaymentSessionsWorkflow(container).run({input:{payment_collection_id:collection.id,provider_id:"pp_precision_qa",customer_id:customer.id}}));assert(valid.id);
  results.push({forgery_refusals:3,session_count_before_valid:0,valid_native_workflow:true});save();
}
