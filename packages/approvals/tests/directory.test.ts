import {test} from "node:test";
import assert from "node:assert/strict";
import {GET as storeList} from "../src/api/store/b2b/companies/[company_id]/approvals/route";
import {GET as adminList} from "../src/api/admin/approvals/route";
import {GET as adminDetail} from "../src/api/admin/approvals/[id]/route";
function fixture(role:"admin"|"employee"="employee") {
 const rows=[
  ["r0","A","own","pending"],["r1","A","other","pending"],["r2","A","own","rejected"],["r3","B","own","pending"],["r4","A","own","pending"],["r5","A","own","pending"],
 ].map(([id,company_id,buyer_id,status],i)=>({id,company_id,buyer_id,cart_id:"cart-"+id,status,type:"admin",created_by:"c-"+buyer_id,created_at:new Date(Date.UTC(2026,11,1,i)).toISOString(),updated_at:new Date(Date.UTC(2026,11,1,i)).toISOString(),handled_by:null,consumed_order_id:null,data:{id,company_id,buyer_id,customer_id:"c-"+buyer_id,cart_id:"cart-"+id,status,type:"admin",amount:"0.12345678901234567891",currency_code:"eur",snapshot:{items:[{title:"Bolts",quantity:1,unit_price:"0.12345678901234567891"}]},snapshot_hash:"hash-"+id,period:"2026-12-01T00:00:00.000Z",policy_version:1,policy_limit:"1",handled_by:null,handled_at:null,invalidated_by:null,invalidated_at:null,reservation_id:null,consumed_order_id:null,private_receipt:"server-receipt-secret"}}));
 const calls={companies:0,buyers:0,customers:0};
 const match=(row:any,filter:any)=>Object.entries(filter).every(([key,value])=>Array.isArray(value)?value.includes(row[key]):row[key]===value);
 const page=(filter:any,options:any)=>{const all=rows.filter(row=>match(row,filter)).sort((a,b)=>b.created_at.localeCompare(a.created_at));return {rows:all.slice(options.offset??0,(options.offset??0)+(options.limit??100)),count:all.length,limit:options.limit??100,offset:options.offset??0};};
 const services:any={
  approval:{listApprovals:async(filter:any,options:any)=>page(filter,{limit:options.take,offset:options.skip}).rows,pageApprovals:async(filter:any,options:any)=>page(filter,options),retrieveApproval:async(id:string)=>rows.find(row=>row.id===id),listApprovalOutboxes:async()=>[],listApprovalReservations:async()=>[]},
  b2b_core:{retrieveCompany:async()=>({id:"A",status:"active"}),listCompanies:async(filter:any)=>{calls.companies++;return [{id:"A",name:"Atelier"},{id:"B",name:"Other Company"}].filter(row=>match(row,filter));},listBuyers:async(filter:any)=>{calls.buyers++;return [{id:"own",company_id:"A",customer_id:"c-own",active:true,role},{id:"other",company_id:"A",customer_id:"c-other",active:true,role:"employee"}].filter(row=>match(row,filter));}},
  customer:{listCustomers:async(filter:any)=>{calls.customers++;return [{id:"c-own",first_name:"Camille",last_name:"Martin"},{id:"c-other",first_name:"Louis",last_name:"Robert"}].filter(row=>match(row,filter));}},
 };
 let output:any;
 const req:any={scope:{resolve:(name:string)=>services[name]},params:{company_id:"A",id:"r0"},auth_context:{actor_type:"customer",actor_id:"c-own"},query:{limit:"2",offset:"1",status:"pending",buyer_id:"other"}};
 const res:any={json:(value:any)=>{output=value;return value;}};
 return {req,res,rows,calls,services,output:()=>output,run:(handler:typeof storeList)=>handler(req,res)};
}
test("Store directory filters the actual Employee before page/count and returns a flat exact domain",async()=>{
 const f=fixture();await f.run(storeList);const out=f.output();assert.equal(out.count,3);assert.equal(out.limit,2);assert.equal(out.offset,1);
 assert.deepEqual(out.approvals.map((row:any)=>row.id),["r4","r0"]);assert.equal(out.approvals[0].amount,"0.12345678901234567891");assert(!("data" in out.approvals[0]));assert(!JSON.stringify(out).includes("server-receipt-secret"));
});
test("Company Admin requester/status filters run before pagination",async()=>{
 const f=fixture("admin");f.req.query.offset="0";await f.run(storeList);assert.equal(f.output().count,1);assert.equal(f.output().approvals[0].id,"r1");
});
test("directory pagination and ordering reject unbounded or unsupported input",async()=>{
 for(const query of [{limit:"101"},{offset:"100001"},{status:"executing"},{order:"company_name"}]) {
  const f=fixture();f.req.query=query;await assert.rejects(f.run.bind(null,storeList),{type:"invalid_data"});
 }
});
test("merchant directory has scoped filters and batches Company/Buyer/customer enrichment",async()=>{
 const f=fixture();f.req.auth_context={actor_type:"user",actor_id:"merchant"};f.req.query={company_id:"A",status:"pending",limit:"20",offset:"0"};
 await f.run(adminList);assert.equal(f.output().count,4);assert(f.output().approvals.every((row:any)=>row.company.id==="A"));
 assert.equal(f.output().approvals.find((row:any)=>row.buyer_id==="own").buyer.first_name,"Camille");
 assert.deepEqual(f.calls,{companies:1,buyers:1,customers:1});
});
test("merchant detail exposes commercial snapshot and persisted activity without private receipt data",async()=>{
 const f=fixture();f.req.auth_context={actor_type:"user",actor_id:"merchant"};await f.run(adminDetail);
 assert.equal(f.output().approval.snapshot.items[0].title,"Bolts");assert.equal(f.output().activity[0].event,"approval.requested");assert(!JSON.stringify(f.output()).includes("server-receipt-secret"));
});
