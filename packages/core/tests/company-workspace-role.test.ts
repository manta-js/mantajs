import "reflect-metadata";
import test from "node:test";
import assert from "node:assert/strict";
import { myCompanies } from "../src/lib/store";
test("workspace roles follow each current membership, never a global Customer role",async()=>{
 const svc={listBuyers:async(filters:any)=>{assert.deepEqual(filters,{customer_id:"customer",active:true});return[{id:"buyer_a",company_id:"a",customer_id:"customer",active:true,role:"member"},{id:"buyer_b",company_id:"b",customer_id:"customer",active:true,role:"admin"}];},listAndCountCompanies:async(filters:any)=>{assert.deepEqual(filters,{id:["a","b"],status:"active"});return[[{id:"a",name:"A"},{id:"b",name:"B"}],2];}};
 let body:any;await myCompanies({scope:{resolve:()=>svc},query:{limit:"20",offset:"0"},auth_context:{actor_id:"customer",actor_type:"customer"}}as any,{json:(value:any)=>{body=value}}as any);
 assert.equal(body.companies[0].buyer_role,"member");assert.equal(body.companies[1].buyer_role,"admin");assert.equal(body.companies[0].buyer_id,"buyer_a");
 assert.ok(!body.companies[0].buyer_capabilities.includes("invitations.manage"));
 assert.ok(body.companies[1].buyer_capabilities.includes("invitations.manage"));
});
