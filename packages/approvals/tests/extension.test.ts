import {test} from "node:test";
import assert from "node:assert/strict";
import {createApprovalsExtension} from "../src/extensions";
import type {B2BCheckoutPrepareInput,B2BExtensionContext} from "@mantajs/core/extensions";
const input:B2BCheckoutPrepareInput={schema_version:1,operation:"cart.complete",commerce_type:"b2b",company_id:"A",customer_id:"customer",actor:{type:"customer",id:"customer"},origin:"store",cart_id:"cart",currency_code:"eur",region_id:"region",sales_channel_id:"channel",email:null,items:[],total:10,credit_lines:[],idempotency_key:"checkout1"};
function context(role:"admin"|"employee",calls:{checks:number;holds:number}):B2BExtensionContext {
 return {container:{resolve:(name:string)=>name==="b2b_core"?{retrieveCompany:async()=>({status:"active"}),listBuyers:async()=>[{id:"membershipA",company_id:"A",customer_id:"customer",active:true,role}]}:{canPlace:async(candidate:{buyer_id:string;role:string})=>{assert.equal(candidate.buyer_id,"membershipA");assert.equal(candidate.role,role);calls.checks++;return true;},preparePlacement:async()=>{calls.holds++;return {id:"receipt",generation:1,budget_id:"budget"};}}} as unknown as B2BExtensionContext["container"]};
}
test("Company Admin checkout bypasses Employee quota and snapshot resolver",async()=>{
 const calls={checks:0,holds:0};const extension=createApprovalsExtension({resolvePlacement:async()=>{throw new Error("Employee adapter must not affect Admin");}});
 assert.equal(await extension.prepareCheckout!(input,context("admin",calls)),undefined);assert.deepEqual(calls,{checks:0,holds:0});
});
test("Employee preflight reloads scoped membership and only lifecycle takes hold",async()=>{
 const calls={checks:0,holds:0};const extension=createApprovalsExtension({resolvePlacement:async()=>({cart_id:"cart",currency_code:"eur",amount:"10",snapshot:{total:"10",company_id:"A"}})});
 assert.equal(await extension.authorizeEmployeePlacement(input,context("employee",calls)),true);assert.deepEqual(calls,{checks:1,holds:0});
 await extension.prepareCheckout!(input,context("employee",calls));assert.deepEqual(calls,{checks:1,holds:1});
});
test("disabled provider never grants Employee placement",async()=>{
 const extension=createApprovalsExtension({isEnabled:()=>false,resolvePlacement:async()=>{throw new Error("disabled");}});
 assert.equal(await extension.authorizeEmployeePlacement(input,context("employee",{checks:0,holds:0})),false);
});
