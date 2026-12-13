import {test} from "node:test";
import assert from "node:assert/strict";
import {requestCandidate} from "../src/api/helpers";
import approvalsLoader from "../src/loaders/approvals";
import {B2BExtensionRegistry} from "@mantajs/core/extensions";
import {createApprovalsExtension, approvalSnapshotHash} from "../src/extensions";
import type {B2BCheckoutPrepareInput,B2BExtensionContext} from "@mantajs/core/extensions";
const input:B2BCheckoutPrepareInput={schema_version:1,operation:"cart.complete",commerce_type:"b2b",company_id:"A",customer_id:"customer",actor:{type:"customer",id:"customer"},origin:"store",cart_id:"cart",currency_code:"eur",region_id:"r",sales_channel_id:"s",email:null,items:[],total:1,credit_lines:[],idempotency_key:"attempt"};
function fixture(){
 const cart:any={id:"cart",customer_id:"customer",currency_code:"eur",total:"0.1",credit_line_total:"0.2",items:[{id:"item",variant_id:"variant",quantity:1,unit_price:"0.3"}],shipping_methods:[],metadata:{b2b_context:{company_id:"A"}}};
 let candidate:any;
 const services:any={b2b_core:{retrieveCompany:async()=>({id:"A",status:"active",currency_code:"eur"}),listBuyers:async()=>[{id:"buyer",company_id:"A",customer_id:"customer",active:true,role:"employee"}],listCartContexts:async()=>[{company_id:"A"}]},customer:{retrieveCustomer:async()=>({id:"customer"})},query:{graph:async()=>({data:[cart]})},approval:{listApprovals:async()=>[],preparePlacement:async(value:any)=>{candidate=value;return {id:"receipt",budget_id:"budget",generation:1};}}};
 const context={container:{resolve:(name:string)=>services[name],hasRegistration:(name:string)=>name in services}} as unknown as B2BExtensionContext;
 return {cart,services,context,candidate:()=>candidate};
}
test("default native adapter reloads authorized cart and adds financing exactly",async()=>{
 const f=fixture();await createApprovalsExtension().prepareCheckout!(input,f.context);
 assert.equal(f.candidate().amount,"0.3");assert.equal(f.candidate().buyer_id,"buyer");
 const hash=f.candidate().snapshot_hash;f.cart.total="0";f.cart.credit_line_total="0.3";
 await createApprovalsExtension().prepareCheckout!(input,f.context);assert.equal(f.candidate().snapshot_hash,hash);
 f.cart.items[0].quantity=2;assert.notEqual(approvalSnapshotHash(f.candidate().snapshot),approvalSnapshotHash({...f.candidate().snapshot,items:f.cart.items}));
});
test("native adapter preserves Company shared carts and rejects mismatched currency",async()=>{
 const f=fixture();f.cart.customer_id="other";
 await createApprovalsExtension().prepareCheckout!(input,f.context);assert.equal(f.candidate().customer_id,"customer");
 f.cart.customer_id="customer";f.cart.currency_code="usd";
 await assert.rejects(async()=>createApprovalsExtension().prepareCheckout!(input,f.context));
});
test("native adapter selects server scoped approved candidate, not client metadata",async()=>{
 const f=fixture();f.cart.metadata.approval_id="forged";
 f.services.approval.listApprovals=async(filter:any)=>{assert.deepEqual(filter,{company_id:"A",buyer_id:"buyer",cart_id:"cart",status:"approved",consumed_order_id:null});return [{id:"server-approved"}];};
 await createApprovalsExtension().prepareCheckout!(input,f.context);assert.equal(f.candidate().approval_id,"server-approved");
});

test("native candidate rejects a Company binding mismatch",async()=>{
 const f=fixture();f.services.b2b_core.listCartContexts=async()=>[{company_id:"B"}];
 await assert.rejects(async()=>createApprovalsExtension().prepareCheckout!(input,f.context));
});
test("native snapshot detaches submitted item conditions from mutable graph records",async()=>{
 const f=fixture();await createApprovalsExtension().prepareCheckout!(input,f.context);
 const candidate=f.candidate(),hash=approvalSnapshotHash(candidate.snapshot);
 f.cart.items[0].quantity=10;f.cart.shipping_methods.push({id:"new-method"});
 assert.equal(approvalSnapshotHash(candidate.snapshot),hash);
 await createApprovalsExtension().prepareCheckout!(input,f.context);
 assert.notEqual(f.candidate().snapshot_hash,hash);
});
test("container resolver override also applies to the automatic extension",async()=>{
 const f=fixture();f.services.approvalPlacementResolver=async()=>({cart_id:"cart",currency_code:"eur",amount:"42",snapshot:{server:"custom"}});
 await createApprovalsExtension().prepareCheckout!(input,f.context);assert.equal(f.candidate().amount,"42");
});

test("Store request submission uses the default native resolver without application setup",async()=>{
 const f=fixture();
 const req={scope:f.context.container,params:{company_id:"A"},auth_context:{actor_type:"customer",actor_id:"customer"},body:{total:"999",role:"admin"}};
 const candidate=await requestCandidate(req as unknown as Parameters<typeof requestCandidate>[0],"cart");
 assert.equal(candidate.amount,"0.3");assert.equal(candidate.role,"employee");assert.equal(candidate.buyer_id,"buyer");
});
test("plugin loader registers the Approval lifecycle automatically",async()=>{
 const f=fixture();const registry=new B2BExtensionRegistry();f.services.b2b_core.extensions=registry;
 approvalsLoader({container:f.context.container});
 assert.equal(registry.list()[0].id,"mantajs.approvals");assert.equal(registry.has("prepareCheckout"),true);
});

test("snapshot ignores refresh timestamps and promotion usage but binds commercial changes",async()=>{
 const f=fixture();f.cart.promotions=[{id:"promo",code:"TEN",used:1,updated_at:"before"}];
 await createApprovalsExtension().prepareCheckout!(input,f.context);const hash=f.candidate().snapshot_hash;
 f.cart.items[0].updated_at="after";f.cart.promotions[0].used=2;f.cart.promotions[0].updated_at="after";
 await createApprovalsExtension().prepareCheckout!(input,f.context);assert.equal(f.candidate().snapshot_hash,hash);
 f.cart.items[0].unit_price="0.31";
 await createApprovalsExtension().prepareCheckout!(input,f.context);assert.notEqual(f.candidate().snapshot_hash,hash);
});

test("native raw totals and raw item prices retain twenty decimals before hashing",async()=>{
 const f=fixture(),value="0.12345678901234567891";
 f.cart.total=0.12345678901234568;f.cart.raw_total={value,precision:20};f.cart.credit_line_total=0;f.cart.raw_credit_line_total={value:"0",precision:20};
 f.cart.items[0].unit_price=0.12345678901234568;f.cart.items[0].raw_unit_price={value,precision:20};
 await createApprovalsExtension().prepareCheckout!(input,f.context);
 assert.equal(f.candidate().amount,value);assert.equal(f.candidate().snapshot.items[0].unit_price,value);
});
test("large native amounts remain decimal strings instead of scientific notation",async()=>{
 const f=fixture();f.cart.total="1000000000000000000000000.1";f.cart.credit_line_total="0.2";
 await createApprovalsExtension().prepareCheckout!(input,f.context);
 assert.equal(f.candidate().amount,"1000000000000000000000000.3");
});

/** A normal approved Employee checkout already owns its durable native session
 * and held Approval receipt before Medusa marks the Cart complete internally. */
async function approvedPaymentFixture(projectNativeTotals=false) {
 const f=fixture();
 // Core's cartFields and the richer Approvals graph intentionally expose
 // different raw aggregate fields, as Medusa's real Query service does.
 if(projectNativeTotals)f.services.query.graph=async({fields}:{fields:string[]})=>({data:[{
  ...f.cart,
  ...(fields.includes("raw_subtotal")?{
   raw_subtotal:{value:"0.1",precision:20},raw_tax_total:{value:"0",precision:20},
   raw_discount_total:{value:"0",precision:20},raw_shipping_total:{value:"0",precision:20},
  }:{}),
 }]});
 const extension=createApprovalsExtension();
 const registry=new B2BExtensionRegistry();registry.register(extension);f.services.b2b_core.extensions=registry;
 f.services.approval.listApprovals=async()=>[{id:"approved-request"}];
 f.cart.metadata.b2b_placement="placement";
 f.cart.payment_collection={id:"collection",amount:"0.1",raw_amount:{value:"0.1",precision:20},currency_code:"eur",payment_sessions:[{id:"session"}]};
 await extension.prepareCheckout!(input,f.context);
 const original=f.candidate();
 const reservation={id:"receipt",budget_id:"budget",data:{id:"receipt",budget_id:"budget",generation:1,status:"held",cart_id:"cart",idempotency_key:"approvals:attempt",snapshot_hash:original.snapshot_hash,approval_id:"approved-request"}};
 f.services.approval.retrieveApprovalReservation=async(id:string)=>{assert.equal(id,"receipt");return reservation;};
 let currentPolicy=true;
 f.services.approval.canPlace=async(candidate:any)=>currentPolicy && candidate.snapshot_hash===original.snapshot_hash && candidate.approval_id==="approved-request" && reservation.data.status==="held";
 const {paymentCandidate,paymentFingerprint}=await import("../../core/src/lib/company-payment-snapshot");
 const attempt:any={id:"attempt",cart_id:"cart",company_id:"A",actor_customer_id:"customer",buyer_id:"buyer",placement_id:"placement",idempotency_key:"attempt",payment_collection_id:"collection",provider_id:"pp_system_default",payment_session_id:"session",state:"session_bound",receipts:{"mantajs.approvals":{id:"receipt",budget_id:"budget",generation:1}},snapshot_fingerprint:paymentFingerprint(paymentCandidate(f.cart)),authority_fingerprint:paymentFingerprint({customer_id:"customer",buyer_id:"buyer",role:"employee",active:true,company_id:"A",status:"active",currency_code:"eur"})};
 f.services.b2b_core.listCheckoutAttempts=async()=>[attempt];
 let reconciliationReason:string|undefined;
 f.services.b2b_core.markCheckoutAttemptReconciliation=async(_id:string,reason:string)=>{reconciliationReason=reason;attempt.state="reconciliation_required";};
 return {...f,extension,attempt,reservation,original,reconciliationReason:()=>reconciliationReason,refusePolicy:()=>{currentPolicy=false;}};
}
test("approved Employee native session revalidation survives Medusa's pre-authorization completed_at marker",async()=>{
 const f=await approvedPaymentFixture();
 assert.equal(await f.extension.authorizeEmployeePlacement(input,f.context),true);
 // Medusa2.23.1 complete-cart updates completed_at before authorizePaymentSession.
 f.cart.completed_at=new Date().toISOString();
 assert.equal(await f.extension.authorizeEmployeePlacement(input,f.context),true);
 assert.equal(f.attempt.state,"session_bound");
 assert.equal(f.reservation.data.generation,1);
 assert.equal(f.reservation.data.snapshot_hash,f.original.snapshot_hash);
});
test("approved native completion verifies Core's original cart projection before using richer Approval totals",async()=>{
 const f=await approvedPaymentFixture(true);
 assert.equal(await f.extension.authorizeEmployeePlacement(input,f.context),true);
 assert.equal(f.original.snapshot.subtotal,"0.1");
 assert.equal(f.original.amount,"0.3");
 f.cart.completed_at=new Date().toISOString();
 const allowed=await f.extension.authorizeEmployeePlacement(input,f.context);
 assert.equal(f.reconciliationReason(),undefined);
 assert.equal(allowed,true);
 assert.equal(f.attempt.state,"session_bound");
 assert.equal(f.reservation.data.generation,1);
});
test("a completed Cart still refuses a new preparation or approval request even with an existing receipt",async()=>{
 const f=await approvedPaymentFixture();f.cart.completed_at=new Date().toISOString();
 await assert.rejects(async()=>f.extension.prepareCheckout!({...input,idempotency_key:"new-placement"},f.context));
 await assert.rejects(async()=>requestCandidate({scope:f.context.container,params:{company_id:"A"},auth_context:{actor_type:"customer",actor_id:"customer"}} as unknown as Parameters<typeof requestCandidate>[0],"cart"));
});
test("completed Cart revalidation still requires the initial live receipt and current approval policy",async()=>{
 for(const change of ["session","receipt","generation","commercial","policy"] as const){
  const f=await approvedPaymentFixture();f.cart.completed_at=new Date().toISOString();
  if(change==="session")f.attempt.payment_session_id="other-session";
  if(change==="receipt")f.attempt.receipts={};
  if(change==="generation")f.reservation.data.generation++;
  if(change==="commercial")f.cart.items[0].quantity++;
  if(change==="policy")f.refusePolicy();
  assert.equal(await f.extension.authorizeEmployeePlacement(input,f.context),false,change);
 }
});
