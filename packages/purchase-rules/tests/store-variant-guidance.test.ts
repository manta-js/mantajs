import test from "node:test";
import assert from "node:assert/strict";
import { GET } from "../src/api/store/b2b/companies/[company_id]/purchase-rules/route";
function fixture(query:Record<string,unknown>, channels: string[] = ["channel_a"]) {
 const calls={graph:0,context:0,rules:0};
 const filtersSeen: any[] = [];
 const versions=[{rule_key:"m",name:"M lot",kind:"quantity",product_id:"prod_a",variant_id:"variant_m",currency_code:null,audience:"all_b2b",audience_ids:{ids:[]},value:"2",version:1},{rule_key:"l",name:"L lot",kind:"quantity",product_id:"prod_a",variant_id:"variant_l",currency_code:null,audience:"all_b2b",audience_ids:{ids:[]},value:"32",version:2}];
 const scope={resolve:(name:string)=>{
  if(name==="customer")return{retrieveCustomer:async()=>({id:"buyer"})};
  if(name==="b2b_core")return{retrieveCompany:async()=>({id:"company",status:"active"}),listBuyers:async()=>[{company_id:"company",customer_id:"buyer",active:true}],getCompanyGroupIds:async()=>{calls.context++;return[];}};
  if(name==="query")return{graph:async({entity,filters}:any)=>{
   calls.graph++;filtersSeen.push(filters);const ids=Array.isArray(filters.id)?filters.id:[filters.id];
   const product = (id:string) => ({id, status:id.includes("draft")?"draft":"published", channel:id.includes("foreign")?"channel_other":"channel_a"});
   const candidates=ids.filter((id:string)=>id!=="missing").map((id:string)=>entity==="product"?product(id):{...product(id),product_id:id==="wrong_variant"?"prod_other":"prod_a"});
   const policy=entity==="product"?filters:filters.product;
   return{data:candidates.filter((row:any)=>!policy || ((!policy.status || row.status===policy.status) && (!policy.sales_channels || policy.sales_channels.id.includes(row.channel))))};
  }};
  if(name==="purchase_rules")return{listPurchaseRulesSettings:async()=>[],listCurrentRules:async()=>{calls.rules++;return versions;}};
  throw new Error(name);
 }};
 const req:any={query,params:{company_id:"company"},auth_context:{actor_type:"customer",actor_id:"buyer"},publishable_key_context:{sales_channel_ids:channels},scope};let response:any;
 const run=async()=>{await GET(req,{setHeader(){},json(value:unknown){response=value;}}as any);return response;};
 return{run,calls,filtersSeen};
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

test("Store batch uses native publication/channel filters, hides draft and other-channel variants",async()=>{
 for(const id of ["foreign_variant","draft_variant","missing"])
  await assert.rejects(()=>fixture({variant_ids:[id]}).run(),/not found|not available/);
 const f=fixture({variant_ids:["variant_m"]});await f.run();
 assert.deepEqual(f.filtersSeen[0].product,{status:"published",sales_channels:{id:["channel_a"]}});
 await assert.rejects(()=>fixture({variant_ids:["variant_m"]},["channel_other"]).run(),/not found|not available/);
 await assert.rejects(()=>fixture({variant_ids:["variant_m"]},[]).run(),/storefront key|sales channel/i);
});
test("legacy single-variant and inherited-product guidance share Store catalogue visibility",async()=>{
 for(const query of [{product_id:"prod_a",variant_id:"foreign_variant"},{product_id:"prod_a",variant_id:"draft_variant"},{product_id:"draft_product"},{product_id:"foreign_product"}])
  await assert.rejects(()=>fixture(query).run(),/not found|not available/);
});
