import assert from "node:assert/strict";
import test from "node:test";
import {container} from "@medusajs/framework"
import "../src/workflows/core-bridge"
import {draftOwner} from "@mantajs/core/lib/draft-owner"
const owner=draftOwner(container)!
function scope(row?:object, settings?:object){
 return {resolve:(key:string)=>key==="b2b_proposition_management"?{listQuoteSettings:async()=>settings?[settings]:[],listPropositions:async(filter:object,config:object)=>{
   assert.deepEqual(filter,{draft_order_id:"draft"})
   assert.deepEqual(config,{take:1})
   return row?[row]:[]
 }}:{plugins:[]}} as any
}
test("merchant drafts and customer requests link to a single workspace with stage-specific locking",async()=>{
 for(const [origin,stage,locked] of [["merchant","preparation",false],["customer","negotiation",true]]){
  const result=await owner.management(scope({id:"p/a",company_id:"company",origin,stage}),"draft","company")
  assert.deepEqual(result,{sharing_enabled:true,bound:true,locked,path:"/b2b/sales-proposals/p%2Fa"})
 }
 assert.deepEqual(await owner.management(scope({id:"p",company_id:"other"}),"draft","company"),{bound:true,locked:true})
 assert.deepEqual(await owner.management(scope(),"draft","company"),{sharing_enabled:true})
})

test("saved switches control the native draft footer and Store capabilities independently",async()=>{
 const settings={merchant_initiated:false,customer_initiated:false,assistance:false,merchant_cart:false,changes:false}
 const merchantScope=scope(undefined,settings)
 for(const key of Object.keys(settings) as (keyof typeof settings)[]){
   settings[key]=true
   assert.deepEqual(await owner.capabilities(merchantScope),{
     enabled:["merchant_initiated","customer_initiated","assistance","merchant_cart"].includes(key),
     canInitiate:key==="customer_initiated",
     merchant:key==="merchant_initiated",
     assistance:key==="assistance",
     messages:true,
     changes:key==="changes",
   })
   assert.deepEqual(await owner.management(merchantScope,"draft","company"),{sharing_enabled:key==="merchant_initiated"})
   settings[key]=false
 }
})
