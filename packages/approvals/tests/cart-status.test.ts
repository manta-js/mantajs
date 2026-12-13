import {test} from "node:test";
import assert from "node:assert/strict";
import {GET} from "../src/api/store/b2b/companies/[company_id]/carts/[cart_id]/approval/route";
function fixture(role:"admin"|"employee"="employee") {
 const records:any[]=[];
 const cart={id:"cart",customer_id:"historical",currency_code:"eur",total:"0.1",credit_line_total:"0.2",items:[]};
 const services:any={
  b2b_core:{listCheckoutAttempts:async()=>[],retrieveCompany:async()=>({id:"A",status:"active",currency_code:"eur"}),listBuyers:async()=>[{id:"buyer",company_id:"A",customer_id:"customer",active:true,role}],listCartContexts:async()=>[{company_id:"A"}]},
  customer:{retrieveCustomer:async()=>({id:"customer"})},query:{graph:async()=>({data:[cart]})},
  approval:{
   listApprovals:async(filter:any)=>records.filter(row=>!filter.buyer_id || row.buyer_id===filter.buyer_id).filter(row=>Array.isArray(filter.status)?filter.status.includes(row.status):row.status===filter.status),
   monthlyAutonomy:async(input:any)=>{assert.deepEqual(input,{company_id:"A",buyer_id:"buyer",currency_code:"eur"});return {period:"2026-12-01T00:00:00.000Z",limit:"1",version:1,committed:"0.6",reserved:"0.1",remaining:"0.3"};},
   canPlace:async(candidate:any)=>{assert.equal(candidate.amount,"0.3");assert.equal(candidate.buyer_id,"buyer");return true;},
   preparePlacement:async()=>{throw new Error("GET cannot reserve");},requestApproval:async()=>{throw new Error("GET cannot create a request");},
  },
 };
 let result:any;
 const req={scope:{resolve:(name:string)=>services[name],hasRegistration:(name:string)=>name in services},params:{company_id:"A",cart_id:"cart"},auth_context:{actor_type:"customer",actor_id:"customer"},query:{amount:"999",role:"admin",buyer_id:"forged"}};
 const res={json:(value:any)=>{result=value;return value;}};
 return {records,cart,services,req,res,result:()=>result,run:()=>GET(req as unknown as Parameters<typeof GET>[0],res as unknown as Parameters<typeof GET>[1])};
}
function record(buyer_id:string,status="pending") {
 return {id:"request",company_id:"A",buyer_id,cart_id:"cart",status,data:{id:"request",company_id:"A",buyer_id,cart_id:"cart",status,amount:"9000",snapshot:{private:"conditions"},policy_limit:"secret-other-buyer"}};
}
test("GET computes exact current Employee status from server resources without writes",async()=>{
 const f=fixture();await f.run();const result=f.result();
 assert.equal(result.role,"employee");assert.equal(result.buyer_id,"buyer");assert.equal(result.amount,"0.3");assert.equal(result.currency_code,"eur");
 assert.equal(result.limit,"1");assert.equal(result.committed,"0.6");assert.equal(result.reserved,"0.1");assert.equal(result.remaining,"0.3");
 assert.equal(result.can_place,true);assert.equal(result.approval_required,false);
});
test("Employee cannot read another requester's snapshot or budget on a shared Company cart",async()=>{
 const f=fixture();f.records.push(record("other-buyer"));await f.run();
 assert.equal(f.result().can_place,false);assert.equal(f.result().blocked_reason,"another_requester");
 assert.deepEqual(f.result().request,{id:"request",status:"pending",buyer_id:"other-buyer"});
 assert.equal(f.result().limit,"1");assert.equal(f.result().committed,"0.6");
 assert(!JSON.stringify(f.result()).includes("secret-other-buyer"));assert(!JSON.stringify(f.result()).includes("conditions"));
});
test("Company Admin remains unlimited but cannot take over an active Employee request",async()=>{
 const f=fixture("admin");f.records.push(record("other-buyer","approved"));await f.run();
 assert.equal(f.result().limit,null);assert.equal(f.result().remaining,null);assert.equal(f.result().can_place,false);
 assert.deepEqual(f.result().request.snapshot,{private:"conditions"});
});
test("Company Admin places directly when no Employee request blocks the cart",async()=>{
 const f=fixture("admin");await f.run();assert.equal(f.result().can_place,true);assert.equal(f.result().approval_required,false);
});
test("Employee GET delegates the server-selected approved candidate to the real placement policy",async()=>{
 const f=fixture();f.records.push(record("buyer","approved"));f.services.approval.canPlace=async(candidate:any)=>candidate.approval_id==="request";
 await f.run();assert.equal(f.result().can_place,true);assert.deepEqual(f.result().request.snapshot,{private:"conditions"});
});
test("GET requires the current authenticated Buyer and Company cart binding",async()=>{
 const f=fixture();f.services.b2b_core.listCartContexts=async()=>[{company_id:"B"}];await assert.rejects(f.run,{type:"forbidden"});
 const unauth=fixture();unauth.req.auth_context.actor_type="user";await assert.rejects(unauth.run,{type:"unauthorized"});
});

test("GET refuses even Admin takeover of a nonresumable native payment attempt without writing",async()=>{
 const f=fixture("admin");f.services.b2b_core.listCheckoutAttempts=async()=>[{company_id:"A",cart_id:"cart",actor_customer_id:"another-customer",snapshot_fingerprint:"changed",authority_fingerprint:"changed",receipts:{},state:"session_bound"}];
 await f.run();assert.equal(f.result().can_place,false);assert.equal(f.result().blocked_reason,"payment_reconciliation");assert.equal(f.result().limit,null);
});
