import {test} from "node:test";
import assert from "node:assert/strict";
import {dispatchApprovalNotifications} from "../src/lib/notifications";
import type {MedusaContainer} from "@medusajs/framework/types";
const storefront="https://store.example.test/fr/business-approvals";
function fixture(event="approval.pending") {
 let available=true,submitted=0;const deferred:string[]=[],captured:any[]=[];
 const row={id:"event1",event,approval_id:"request1",company_id:"A",buyer_id:"requester",status:"processing",claim_token:"claim1",attempts:1,total_attempts:1};
 const approval:any={cart_id:"cart",id:"request1",company_id:"A",buyer_id:"requester",customer_id:"customer-requester",amount:"0.12345678901234567891",currency_code:"eth",status:event.split(".")[1]};
 const buyers=[
  {id:"requester",company_id:"A",customer_id:"customer-requester",role:"admin",active:true},
  {id:"admin",company_id:"A",customer_id:"customer-admin",role:"admin",active:true},
  {id:"employee",company_id:"A",customer_id:"customer-employee",role:"employee",active:true},
  {id:"inactive",company_id:"A",customer_id:"customer-inactive",role:"admin",active:false},
  {id:"foreign",company_id:"B",customer_id:"customer-foreign",role:"admin",active:true},
 ];
 const services:any={
  approval:{
   pendingOutbox:async()=>[row],
   claimOutbox:async()=>{if(!available)return [];available=false;return [row];},
   renewOutboxLease:async()=>true,
   retrieveApproval:async()=>({...approval,data:approval}),
   markOutboxSubmitted:async()=>{submitted++;return true;},
   failOutboxSubmission:async(_id:string,_token:string,reason:string)=>{deferred.push(reason);return "pending";},
  },
  b2b_core:{retrieveCompany:async()=>({id:"A",name:"Atelier\n<Rivage>",status:"active"}),listBuyers:async(filter:any,config:any={})=>buyers.filter(buyer=>Object.entries(filter).every(([key,value])=>Array.isArray(value)?value.includes((buyer as any)[key]):(buyer as any)[key]===value)).slice(config.skip??0,(config.skip??0)+(config.take??100))},
  customer:{retrieveCustomer:async(id:string)=>({id,email:`${id}@example.test`,first_name:id==="customer-requester"?"<Camille>":"Alex",last_name:"Martin"})},
  notification:{listNotifications:async()=>[],updateNotifications:async()=>[],createNotifications:async(value:any)=>{captured.push(value);return {id:"noti_capture",status:"success"};}},
 };
 const container={resolve:(name:string)=>services[name],hasRegistration:(name:string)=>name in services} as unknown as MedusaContainer;
 return {container,row,approval,buyers,services,captured,deferred,submitted:()=>submitted,reset:()=>{available=true;row.attempts++;row.total_attempts++;row.claim_token="claim"+row.attempts;}};
}
// Exercise the public JavaScript API without an application recipient resolver.
const dispatchDefault=(container:MedusaContainer)=>Reflect.apply(dispatchApprovalNotifications,undefined,[container]);
test("default notification dispatch resolves distinct active Company Admins and renders native email content",async()=>{
 process.env.MANTA_APPROVALS_STOREFRONT_URL=storefront;const f=fixture();
 const result=await dispatchDefault(f.container);
 assert.equal(result.submitted,1);assert.equal(f.submitted(),1);assert.equal(f.captured.length,1);
 const email=f.captured[0];assert.equal(email.to,"customer-admin@example.test");assert.equal(email.channel,"email");
 assert(email.content.subject);assert(!/[\r\n]/.test(email.content.subject));assert(email.content.html.includes("&lt;Camille&gt;"));assert(email.content.html.includes("&lt;Rivage&gt;"));
 assert(!email.content.html.includes("<Camille>"));assert(email.content.text.includes(f.approval.amount));
 const url=new URL(email.content.text.match(/https:\/\/[^\s]+/)![0]);
 assert.equal(url.pathname,"/fr/business-approvals");assert.equal(url.searchParams.get("company_id"),"A");assert.equal(url.searchParams.get("approval_id"),"request1");
});
test("approved and rejected decisions notify the actual requester rather than the approvers",async()=>{
 process.env.MANTA_APPROVALS_STOREFRONT_URL=storefront;
 for(const event of ["approval.approved","approval.rejected","approval.invalidated"]) {
  const f=fixture(event);await dispatchDefault(f.container);assert.equal(f.captured.length,1);assert.equal(f.captured[0].to,"customer-requester@example.test");
 }
});
test("missing storefront configuration defers durably without claiming an email was submitted",async()=>{
 delete process.env.MANTA_APPROVALS_STOREFRONT_URL;const f=fixture();const result=await dispatchDefault(f.container);
 assert.equal(result.submitted,0);assert.equal(result.deferred,1);assert.equal(f.submitted(),0);assert.equal(f.captured.length,0);assert.equal(f.deferred.length,1);
});
test("provider errors retain retry state and never store a raw provider secret",async()=>{
 process.env.MANTA_APPROVALS_STOREFRONT_URL=storefront;const f=fixture();
 f.services.notification.createNotifications=async()=>{throw new Error("Authorization Bearer private-provider-token");};
 const result=await dispatchDefault(f.container);assert.equal(result.deferred,1);assert.equal(f.submitted(),0);
 assert.equal(f.deferred.length,1);assert(!f.deferred[0].includes("private-provider-token"));
});
test("Company scope mismatch cannot notify recipients or mark the outbox submitted",async()=>{
 process.env.MANTA_APPROVALS_STOREFRONT_URL=storefront;const f=fixture();f.approval.company_id="B";
 await dispatchDefault(f.container);assert.equal(f.captured.length,0);assert.equal(f.submitted(),0);assert.equal(f.deferred.length,1);
});
test("overlapping dispatchers rely on an exclusive durable claim",async()=>{
 process.env.MANTA_APPROVALS_STOREFRONT_URL=storefront;const f=fixture();
 await Promise.all([dispatchDefault(f.container),dispatchDefault(f.container)]);assert.equal(f.captured.length,1);assert.equal(f.submitted(),1);
});
