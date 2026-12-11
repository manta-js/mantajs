import "reflect-metadata";
import assert from "node:assert/strict";
import test from "node:test";
import knex from "knex";
import { createMedusaContainer, Modules, ContainerRegistrationKeys } from "@medusajs/framework/utils";
import { asValue } from "@medusajs/framework/awilix";
import companyBuyerGranted from "../src/subscribers/company-buyer-granted";
import { buyerNoticeDeliveries, buyerNoticeKey, BUYER_NOTICE_TEMPLATE } from "../src/lib/buyer-notifications";
const envelope:any={event_id:"grant-one",schema_version:1,occurred_at:"2026-12-11T12:00:00Z",company_id:"company",resource:{type:"buyer",id:"buyer"},customer_id:"customer",origin:"admin",action:"granted",actor:{type:"user",id:"merchant"},from:{active:false},to:{active:true}};
function fixture(provider: "ready"|"missing"|"failed"="ready", enabled=true) {
 const records:any[]=[],sent:any[]=[],warnings:string[]=[],locks:string[]=[];let active=true,registered=true;
 const container=createMedusaContainer();container.register({
  logger:asValue({warn:(message:string)=>warnings.push(message)}),
  [Modules.LOCKING]:asValue({execute:async(key:string,work:()=>Promise<any>)=>{locks.push(key);return work();}}),
  b2b_core:asValue({listAdmissionSettings:async()=>[{enabled}],listBuyers:async(filter:any)=>{assert.deepEqual(filter,{id:"buyer",company_id:"company",customer_id:"customer",active:true});return active?[{id:"buyer"}]:[];},retrieveCompany:async()=>({id:"company",name:"Atelier Opaline Angers"})}),
  [Modules.CUSTOMER]:asValue({retrieveCustomer:async()=>({id:"customer",has_account:registered,email:"owned@example.test",first_name:"Noémie",last_name:"Petit"})}),
  [Modules.NOTIFICATION]:asValue({createNotifications:async(input:any)=>{const existing=records.find(row=>row.idempotency_key===input.idempotency_key);if(existing?.status==="success")return existing;const row=existing||{...input,id:`notice-${records.length}`,created_at:new Date()};if(!existing)records.push(row);row.provider_id=provider==="missing"?null:"native-email-provider";row.status=provider==="ready"?"success":"failure";if(provider!=="ready")throw Error("provider_secret raw failure must not escape");sent.push(input);return row;}}),
 });
 return{container,records,sent,warnings,locks,revoke:()=>{active=false;},guest:()=>{registered=false;}};
}
const invoke=(f:ReturnType<typeof fixture>,data=envelope)=>companyBuyerGranted({container:f.container,event:{name:"b2b.buyer.granted",data}} as any);
test("the existing disabled email preference suppresses privileged notices without requiring an acceptance URL",async()=>{const f=fixture("ready",false);await invoke(f);assert.deepEqual(f.records,[]);});
test("real BuyerGranted subscriber uses native notification resource/idempotency and canonical names, with no acceptance URL dependency",async()=>{
 const f=fixture();await invoke(f);await invoke(f);assert.equal(f.sent.length,1);assert.equal(f.records.length,1);
 const row=f.sent[0];assert.equal(row.template,BUYER_NOTICE_TEMPLATE);assert.equal(row.resource_id,"buyer");assert.equal(row.resource_type,"b2b_buyer");assert.equal(row.receiver_id,"customer");assert.equal(row.idempotency_key,buyerNoticeKey(envelope.event_id));
 assert.match(row.content.subject,/Atelier Opaline Angers/);assert.match(row.content.html,/Company access added/);
 assert.deepEqual(row.data,{companyId:"company",companyName:"Atelier Opaline Angers",customerId:"customer",customerName:"Noémie Petit"});assert.ok(!JSON.stringify(row.data).includes("token"));
 await invoke(f,{...envelope,event_id:"grant-after-revoke"});assert.equal(f.sent.length,2);assert.notEqual(f.records[0].idempotency_key,f.records[1].idempotency_key);
});
test("missing/failed native email provider records honest failure without failing already granted access or exposing raw errors",async()=>{
 for(const provider of ["missing","failed"] as const){const f=fixture(provider);await invoke(f);assert.equal(f.sent.length,0);assert.equal(f.records.length,1);assert.equal(f.records[0].status,"failure");assert.equal(f.records[0].provider_id,provider==="missing"?null:"native-email-provider");assert.ok(f.warnings.length);assert.doesNotMatch(f.warnings.join(" "),/provider_secret|owned@example/);}
});
test("Store acceptance/import events, Guest identities and revoked access do not send an Admin added notice",async()=>{
 for(const origin of ["store","import","system"]){const f=fixture();await invoke(f,{...envelope,origin});assert.deepEqual(f.records,[]);}
 const guest=fixture();guest.guest();await invoke(guest);assert.deepEqual(guest.records,[]);
 const revoked=fixture();revoked.revoke();await invoke(revoked);assert.deepEqual(revoked.records,[]);
});
test("latest notice projection uses one authorized page-bounded native query and never exposes provider/contact data",async()=>{
 const queries:any[]=[],db=knex({client:"pg"});const rows=[{id:"n1",resource_id:"one",provider_id:"native-provider",status:"success",created_at:"2026-12-11T12:00:00Z",data:{secret:true},to:"private@example.test"},{id:"n2",resource_id:"two",provider_id:null,status:"failure",created_at:"2026-12-11T13:00:00Z"},{id:"n3",resource_id:"three",provider_id:"native-provider",status:"failure",created_at:"2026-12-11T14:00:00Z"},{id:"foreign",resource_id:"foreign",status:"success",created_at:new Date()}];
 (db.client as any).runner=(builder:any)=>({run:async()=>{queries.push(builder.toSQL());return rows;}});
 const scope:any={resolve:(name:string)=>{assert.equal(name,ContainerRegistrationKeys.PG_CONNECTION);return db;}};
 const result=await buyerNoticeDeliveries(scope,["one","two","three"]);assert.equal(queries.length,1);assert.match(queries[0].sql,/distinct on \("resource_id"\)/);assert.match(queries[0].sql,/"resource_id" in/);assert.match(queries[0].sql,/"deleted_at" is null/);assert.ok(queries[0].bindings.includes("b2b_buyer"));assert.ok(queries[0].bindings.includes("b2b.buyer.granted"));assert.ok(queries[0].bindings.includes("email"));
 assert.equal(result.get("one")?.status,"sent");assert.deepEqual(result.get("two")?.reason,"email_provider_not_configured");assert.equal(result.get("two")?.status,"not_sent");assert.equal(result.get("three")?.status,"failed");assert.ok(!result.has("foreign"));assert.doesNotMatch(JSON.stringify([...result]),/private@example|secret|native-provider/);
 await assert.rejects(buyerNoticeDeliveries(scope,Array.from({length:101},(_,i)=>String(i))),/bounded/);await db.destroy();
});
