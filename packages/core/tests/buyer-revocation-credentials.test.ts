import "reflect-metadata";
import assert from "node:assert/strict";
import test from "node:test";
import B2BCoreService from "../src/modules/b2b-core/service";
function fixture(options:{inactive?:boolean;legacy?:boolean;fail?:boolean}={}){
 const buyer:any={id:"buyer",company_id:"A",role:"member",customer_id:"exact-customer",active:!options.inactive,revoked_at:options.inactive&&!options.legacy?new Date(1):null};
 const invitations:any[]=[{id:"old",company_id:"A",email:" Current@Example.test ",status:"pending"},{id:"accepted",company_id:"A",email:"current@example.test",status:"accepted"},{id:"other-company",company_id:"B",email:"current@example.test",status:"pending"},{id:"other-recipient",company_id:"A",email:"other@example.test",status:"pending"},{id:"expired",company_id:"A",email:"current@example.test",status:"expired"}];
 const updates:any[]=[],queries:any[]=[],events:any[]=[],sequence:string[]=[];
 const execute=async(sql:string,bindings:any[]=[])=>{queries.push({sql,bindings});if(!sql.startsWith("update b2b_company_invitation"))return[];
  assert.match(sql,/company_id = \?/);assert.match(sql,/status = 'pending'/);assert.match(sql,/deleted_at is null/);assert.match(sql,/select lower\(trim\(.*email\)\) from customer/);assert.match(sql,/id = \?/);assert.match(sql,/customer.*deleted_at is null/);
  assert.equal(bindings.at(-1),"exact-customer");assert.equal(bindings.at(-2),"A");assert.ok(!bindings.some(v=>typeof v==="string"&&v.includes("@")));
  if(options.fail)throw Error("credential update failed");
  for(const invite of invitations)if(invite.company_id==="A"&&invite.status==="pending"&&invite.email.trim().toLowerCase()==="current@example.test")Object.assign(invite,{status:"revoked",revoked_at:bindings[0],revoked_by:bindings[1],revoked_by_type:bindings[2]});return[];
 };
 const service=new B2BCoreService({baseRepository:{getFreshManager:()=>({}),serialize:async(v:any)=>v,transaction:async(work:any)=>{sequence.push("begin");const before=structuredClone({buyer,invitations});try{const result=await work({execute});sequence.push("commit");return result;}catch(error){Object.assign(buyer,before.buyer);invitations.splice(0,invitations.length,...before.invitations);sequence.push("rollback");throw error;}}},event_bus:{emit:async(messages:any[])=>{assert.equal(sequence.at(-1),"commit");events.push(...messages);}},b2bCompanyService:{list:async()=>[{id:"A"}]},b2bBuyerService:{list:async()=>[buyer],update:async(rows:any[])=>{updates.push(...rows);for(const row of rows)Object.assign(buyer,row.data);return[buyer];}}}as any, { commerce: { mode: "mixed" } });
 return{service,buyer,invitations,updates,queries,events,sequence};
}
const actor={actor:{type:"user"as const,id:"merchant"},origin:"admin"as const};
test("revocation atomically cancels only this Company's pending email credentials through the exact native Customer ID",async()=>{
 const f=fixture();await f.service.revokeBuyer("A","exact-customer",actor);
 assert.equal(f.buyer.active,false);assert(f.buyer.revoked_at instanceof Date);const old=f.invitations[0];assert.equal(old.status,"revoked");assert.equal(old.revoked_by,"merchant");assert.equal(old.revoked_by_type,"user");assert.equal(old.revoked_at,f.buyer.revoked_at);
 assert.deepEqual(f.invitations.slice(1).map(i=>i.status),["accepted","pending","pending","expired"]);assert.equal(f.events.filter(e=>e.name==="b2b.buyer.revoked").length,1);
});
test("repeated revoke preserves cutoff and new credentials, but regrant then revoke establishes a new cutoff",async()=>{
 const f=fixture();await f.service.revokeBuyer("A","exact-customer",actor);const cutoff=f.buyer.revoked_at,queries=f.queries.filter(q=>q.sql.startsWith("update b2b_company_invitation")).length;
 f.invitations.push({id:"fresh",company_id:"A",email:"current@example.test",status:"pending"});await f.service.revokeBuyer("A","exact-customer",actor);
 assert.equal(f.buyer.revoked_at,cutoff);assert.equal(f.updates.length,1);assert.equal(f.invitations.at(-1).status,"pending");assert.equal(f.queries.filter(q=>q.sql.startsWith("update b2b_company_invitation")).length,queries);assert.equal(f.events.filter(e=>e.name==="b2b.buyer.revoked").length,1);
 await f.service.grantBuyer("A","exact-customer",actor);await f.service.revokeBuyer("A","exact-customer",actor);assert.notEqual(f.buyer.revoked_at,cutoff);assert.equal(f.invitations.at(-1).status,"revoked");assert.equal(f.events.filter(e=>e.name==="b2b.buyer.revoked").length,2);
});
test("legacy inactive membership without cutoff is normalized once without a duplicate transition event",async()=>{
 const f=fixture({inactive:true,legacy:true});await f.service.revokeBuyer("A","exact-customer");assert(f.buyer.revoked_at instanceof Date);assert.equal(f.invitations[0].status,"revoked");assert.equal(f.invitations[0].revoked_by,null);assert.equal(f.invitations[0].revoked_by_type,null);assert.equal(f.events.filter(e=>e.name==="b2b.buyer.revoked").length,0);
});
test("failure to invalidate credentials rolls back the Buyer and publishes no revoked event",async()=>{
 const f=fixture({fail:true});await assert.rejects(f.service.revokeBuyer("A","exact-customer",actor),/credential update failed/);assert.equal(f.buyer.active,true);assert.equal(f.buyer.revoked_at,null);assert.equal(f.invitations[0].status,"pending");assert.equal(f.events.length,0);assert.equal(f.sequence.at(-1),"rollback");
});
