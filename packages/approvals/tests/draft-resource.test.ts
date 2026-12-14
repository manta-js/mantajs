import {test} from "node:test";
import assert from "node:assert/strict";
import {preparePlacement,completePlacement,requestApproval,decideApproval,canPlace} from "../src/lib/flow";
import {createApprovalsExtension} from "../src/extensions";
import type {ApprovalPort,Placement,Budget,Reservation,Approval,Policy} from "../src/lib/types";
const reference=(row:any)=>row.resource_reference??{type:"cart",id:row.cart_id};
const same=(a:any,b:any)=>a.type===b.type&&a.id===b.id;
function harness(limit="500") {
 let sequence=0,budget:Budget={id:"budget",company_id:"A",buyer_id:"employee",currency_code:"eur",period:"2026-12-01T00:00:00.000Z",reserved:"0",committed:"0"};
 const policy:Policy={id:"policy",company_id:"A",buyer_id:"employee",currency_code:"eur",limit,version:1};
 const reservations=new Map<string,Reservation>(),approvals=new Map<string,Approval>();
 const resourceReservation=async(resource:any)=>[...reservations.values()].find(row=>same(reference(row),resource)&&row.status!=="released");
 const resourceApproval=async(resource:any)=>[...approvals.values()].find(row=>same(reference(row),resource)&&["pending","approved"].includes(row.status)&&!row.consumed_order_id);
 const port={policy:async()=>({...policy}),budget:async()=>({...budget}),saveBudget:async(value:Budget)=>{budget={...value};},reservation:async(key:string)=>[...reservations.values()].find(row=>row.idempotency_key===key),reservationById:async(id:string)=>reservations.get(id),reservationForSnapshot:async(hash:string)=>[...reservations.values()].find(row=>row.snapshot_hash===hash&&row.status!=="released"),resourceReservation,cartReservation:(id:string)=>resourceReservation({type:"cart",id}),saveReservation:async(value:Reservation)=>{reservations.set(value.id,{...value});},approval:async(id:string)=>approvals.get(id),resourceApproval,cartApproval:(id:string)=>resourceApproval({type:"cart",id}),saveApproval:async(value:Approval)=>{approvals.set(value.id,{...value});},outbox:async()=>{},id:()=>"id"+(++sequence)} as ApprovalPort;
 return {port,reservations,approvals,budget:()=>budget};
}
function placement(type:"cart"|"draft_order",id="same-id",value="100"):Placement {
 return {company_id:"A",buyer_id:"employee",customer_id:"customer",role:"employee",cart_id:type==="cart"?id:null,resource_reference:{type,id},...(type==="draft_order"?{resource_revision:7,proposition_id:"offer",acceptance_id:"acceptance"}:{}),currency_code:"eur",amount:value,snapshot:{resource:{type,id},revision:7,items:[{title:"Bolts",quantity:1,unit_price:value}],total:value},snapshot_hash:type+":"+id,idempotency_key:type+":"+id} as unknown as Placement;
}
test("a real Draft reserves and commits without fabricating a Cart ID",async()=>{
 const h=harness(),candidate=placement("draft_order"),receipt=await preparePlacement(h.port,candidate);assert(receipt);
 const saved:any=h.reservations.get(receipt.id);assert.deepEqual(saved.resource_reference,{type:"draft_order",id:"same-id"});assert.equal(saved.cart_id,null);assert.equal(saved.resource_revision,7);
 await completePlacement(h.port,receipt,"same-id");assert.equal(h.budget().committed,"100");assert.equal(h.budget().reserved,"0");
});
test("Cart and Draft of the same textual ID have separate resources and one shared monthly budget",async()=>{
 const h=harness();await preparePlacement(h.port,placement("cart","same-id","400"));await preparePlacement(h.port,placement("draft_order","same-id","100"));assert.equal(h.budget().reserved,"500");
 await assert.rejects(preparePlacement(h.port,placement("draft_order","another-draft","0.00000000000000000001")));
});
test("a Cart hold reduces Draft autonomy instead of granting a second quota",async()=>{
 const h=harness();await preparePlacement(h.port,placement("cart","cart","400"));assert.equal(await canPlace(h.port,placement("draft_order","draft","100")),true);assert.equal(await canPlace(h.port,placement("draft_order","draft","100.00000000000000000001")),false);
});
test("Draft approval uses the same distinct Company Admin decision and exact one-use revision",async()=>{
 const h=harness("0"),candidate=placement("draft_order"),request:any=await requestApproval(h.port,candidate);
 assert.deepEqual(request.resource_reference,{type:"draft_order",id:"same-id"});assert.equal(request.cart_id,null);assert.equal(request.resource_revision,7);
 await decideApproval(h.port,{id:request.id,actor:{company_id:"A",buyer_id:"admin",customer_id:"another-customer",role:"admin"},status:"approved"});
 const approved={...candidate,approval_id:request.id};await assert.rejects(preparePlacement(h.port,{...approved,resource_revision:8} as Placement));
 const receipt=(await preparePlacement(h.port,approved))!;await completePlacement(h.port,receipt,"same-id");assert.equal(h.approvals.get(request.id)?.consumed_order_id,"same-id");await assert.rejects(preparePlacement(h.port,{...approved,idempotency_key:"second-attempt"}));
});
test("a typed Cart reference may not disagree with the legacy Cart ID",async()=>{
 const h=harness();await assert.rejects(preparePlacement(h.port,{...placement("cart"),resource_reference:{type:"cart",id:"different"}} as Placement));
});
test("the extension admits authenticated true Draft placement through a server resolver",async()=>{
 const candidate=placement("draft_order");let checked=false;
 const services:any={b2b_core:{retrieveCompany:async()=>({status:"active"}),listBuyers:async()=>[{id:"employee",company_id:"A",customer_id:"customer",active:true,role:"employee"}]},approval:{canPlace:async(value:any)=>{checked=true;assert.equal(value.cart_id,null);assert.deepEqual(value.resource_reference,{type:"draft_order",id:"same-id"});return true;}}};
 const extension=createApprovalsExtension({resolveDraftPlacement:async()=>candidate} as any);
 const input:any={idempotency_key:"draft-attempt",schema_version:1,operation:"draft.complete",commerce_type:"b2b",company_id:"A",customer_id:"customer",actor:{type:"customer",id:"customer"},origin:"store",cart_id:null,resource_reference:{type:"draft_order",id:"same-id"},resource_revision:7,proposition_id:"offer",acceptance_id:"acceptance",currency_code:"eur",region_id:null,sales_channel_id:null,email:null,items:[],total:"forged-client-total"};
 await (extension as any).validateDraftPlacement(input,{container:{resolve:(name:string)=>services[name]} as any});assert(checked);
});

test("Employee zero denies even a free real Draft and foreign Company budget",async()=>{
 const zero=harness("0");await assert.rejects(preparePlacement(zero.port,placement("draft_order","free","0")));
 const scoped=harness();await assert.rejects(preparePlacement(scoped.port,{...placement("draft_order"),company_id:"B"}));assert.equal(scoped.budget().reserved,"0");
});
test("a held Draft resumes once but cannot change its accepted fact with the same snapshot hash",async()=>{
 const h=harness(),candidate=placement("draft_order"),receipt=await preparePlacement(h.port,candidate);assert(receipt);
 assert.equal(await canPlace(h.port,candidate),true);assert.equal(h.budget().reserved,"100");
 for(const changed of [{acceptance_id:"new-acceptance"},{resource_revision:8},{proposition_id:"another-offer"}]){
  assert.equal(await canPlace(h.port,{...candidate,...changed}),false);await assert.rejects(preparePlacement(h.port,{...candidate,...changed}));
 }
 assert.equal(h.budget().reserved,"100");
});
test("a Cart approval cannot authorize a Draft with a custom identical snapshot hash",async()=>{
 const h=harness("0"),cart=placement("cart"),request=await requestApproval(h.port,cart);
 await decideApproval(h.port,{id:request.id,actor:{company_id:"A",buyer_id:"admin",customer_id:"admin-customer",role:"admin"},status:"approved"});
 const draft={...placement("draft_order"),snapshot_hash:cart.snapshot_hash,approval_id:request.id};await assert.rejects(preparePlacement(h.port,draft));assert.equal(h.budget().reserved,"0");
});
test("Admin Draft callbacks require the actual Customer and refuse active Employee takeover",async()=>{
 const services:any={b2b_core:{retrieveCompany:async()=>({status:"active"}),listBuyers:async()=>[{id:"admin",company_id:"A",customer_id:"admin-customer",active:true,role:"admin"}]},approval:{assertResourceMutable:async(reference:any)=>{assert.deepEqual(reference,{type:"draft_order",id:"draft"});throw Error("Active Employee request");}}};
 const context:any={container:{resolve:(name:string)=>services[name]}},extension=createApprovalsExtension();
 const input:any={schema_version:1,operation:"draft.complete",resource_reference:{type:"draft_order",id:"draft"},resource_revision:7,proposition_id:"offer",acceptance_id:"acceptance",cart_id:null,company_id:"A",customer_id:"admin-customer",actor:{type:"customer",id:"admin-customer"},idempotency_key:"draft-attempt"};
 await assert.rejects(async()=>extension.validateDraftPlacement(input,context),/Active Employee request/);await assert.rejects(async()=>extension.prepareDraftPlacement(input,context),/Active Employee request/);
 await assert.rejects(async()=>extension.prepareDraftPlacement({...input,customer_id:"historical-creator"},context),{type:"not_allowed"});
});
