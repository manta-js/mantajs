import "reflect-metadata";
import assert from "node:assert/strict";
import test from "node:test";
import { B2BExtensionRegistry } from "../src/extensions/registry";
const input = {schema_version:1 as const,company_id:"company_a",buyer_id:"buyer_a",customer_id:"customer_a",action:"cart.prepare" as const,origin:"store" as const};
const context = {container:{} as any};
test("Core alone has no company action policy and preserves standalone operation",async()=>{
 const registry=new B2BExtensionRegistry();
 assert.equal(registry.has("authorizeCompanyAction"),false);
 await registry.authorizeCompanyAction(input,context);
});
test("each company action policy receives a detached immutable identity and actor",async()=>{
 let seen:any;
 const registry=new B2BExtensionRegistry().register({id:"roles",authorizeCompanyAction:async value=>{seen=value;assert.equal(Object.isFrozen(value),true);try {(value as any).company_id="other";} catch {} assert.equal(value.company_id,"company_a");}});
 await registry.authorizeCompanyAction(input,context);
 assert.notEqual(seen,input);assert.equal(seen.company_id,"company_a");assert.equal(input.company_id,"company_a");
});
test("first refusal prevents later authorization callbacks and cannot be changed by a grant return",async()=>{
 const calls:string[]=[];
 const registry=new B2BExtensionRegistry().register({id:"a",order:1,authorizeCompanyAction:async()=>{calls.push("a");throw Error("order permission missing");}}).register({id:"b",order:2,authorizeCompanyAction:async()=>{calls.push("b");}});
 await assert.rejects(registry.authorizeCompanyAction({...input,action:"order.place"},context),/order permission missing/);
 assert.deepEqual(calls,["a"]);
});
