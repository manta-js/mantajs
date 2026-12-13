import test from "node:test";
import assert from "node:assert/strict";
import { GET } from "../src/api/store/b2b/companies/[company_id]/purchase-rules/route";
function fixture(query:Record<string,unknown>) {
 const calls={graph:0,context:0,rules:0};
 const versions=[{rule_key:"m",name:"M lot",kind:"quantity",product_id:"prod_a",variant_id:"variant_m",currency_code:null,audience:"all_b2b",audience_ids:{ids:[]},value:"2",version:1},{rule_key:"l",name:"L lot",kind:"quantity",product_id:"prod_a",variant_id:"variant_l",currency_code:null,audience:"all_b2b",audience_ids:{ids:[]},value:"32",version:2}];
 const scope={resolve:(name:string)=>{
  if(name==="customer")return{retrieveCustomer:async()=>({id:"buyer"})};
  if(name==="b2b_core")return{retrieveCompany:async()=>({id:"company",status:"active"}),listBuyers:async()=>[{company_id:"company",customer_id:"buyer",active:true}],getCompanyGroupIds:async()=>{calls.context++;return[];}};
  if(name==="query")return{graph:async({filters}:any)=>{calls.graph++;const ids=Array.isArray(filters.id)?filters.id:[filters.id];return{data:ids.filter((id:string)=>id!=="missing").map((id:string)=>({id,product_id:id==="wrong_variant"?"prod_other":"prod_a"}))};}};
  if(name==="purchase_rules")return{listPurchaseRulesSettings:async()=>[],listCurrentRules:async()=>{calls.rules++;return versions;}};
  throw new Error(name);
 }};
 const req:any={query,params:{company_id:"company"},auth_context:{actor_type:"customer",actor_id:"buyer"},scope};let response:any;
 const run=async()=>{await GET(req,{setHeader(){},json(value:unknown){response=value;}}as any);return response;};
 return{run,calls};
}
test("batch returns independent lots in one native query/context/rule read, no fictitious quantity verdict",async()=>{
 const f=fixture({product_id:"prod_a",variant_ids:["variant_m","variant_l","variant_m"]});const response=await f.run();
 assert.equal(response.aggregation,"variant");assert.equal(response.product_id,"prod_a");
 assert.deepEqual(response.variants.map((v:any)=>[v.variant_id,v.quantity_multiple]),[["variant_m",2],["variant_l",32]]);
 for(const row of response.variants){assert.equal("allowed"in row,false);assert.equal("quantity"in row,false);assert.equal(row.enabled,true);}
 assert.deepEqual(f.calls,{graph:1,context:1,rules:1});
});
test("batch rejects another product, unknown variants, malformed IDs and more than 100 IDs",async()=>{
 for(const [ids,error] of [ [["wrong_variant"],/does not belong/], [["missing"],/not found/], [["bad/id"],/valid variant_ids/], [Array.from({length:101},(_,i)=>`variant_${i}`),/valid variant_ids/], [[],/valid variant_ids/] ] as const)
  await assert.rejects(()=>fixture({product_id:"prod_a",variant_ids:ids}).run(),error);
 await assert.rejects(()=>fixture({product_id:"prod_a",variant_id:"variant_m",variant_ids:["variant_l"]}).run(),/valid variant_ids/);
});
test("single variant compatibility response stays available",async()=>{
 const response=await fixture({product_id:"prod_a",variant_id:"variant_l"}).run();
 assert.equal(response.variant_id,"variant_l");assert.equal(response.quantity_multiple,32);assert.equal(response.minimum_quantity,32);
});

test("batch can span products without a product_id, native canonical product IDs are returned",async()=>{
 const f=fixture({variant_ids:["variant_m","wrong_variant"]});const response=await f.run();
 assert.deepEqual(response.variants.map((v:any)=>[v.product_id,v.variant_id,v.quantity_multiple]),[["prod_a","variant_m",2],["prod_other","wrong_variant",1]]);
 assert.deepEqual(f.calls,{graph:1,context:1,rules:1});
});
