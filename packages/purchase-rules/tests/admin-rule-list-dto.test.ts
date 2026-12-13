import test from "node:test";
import assert from "node:assert/strict";
import { GET } from "../src/api/admin/b2b/purchase-rule-lists/route";
test("Admin list preserves each variant identity and explicit product inheritance",async()=>{
 const records=[{rule_key:"m",name:"Glove M",kind:"quantity",product_id:"prod_glove",variant_id:"variant_m",currency_code:null,audience:"all_b2b",audience_ids:{ids:[]},value:"2",version:1},{rule_key:"l",name:"Glove L",kind:"quantity",product_id:"prod_glove",variant_id:"variant_l",currency_code:null,audience:"all_b2b",audience_ids:{ids:[]},value:"32",version:1},{rule_key:"legacy",name:"Product fallback",kind:"quantity",product_id:"prod_glove",currency_code:null,audience:"default",audience_ids:{ids:[]},value:"4",version:1}];
 const req:any={query:{},auth_context:{actor_type:"user",actor_id:"merchant"},scope:{resolve:(name:string)=>name==="user"?{retrieveUser:async()=>({id:"merchant"})}:{listCurrentRules:async()=>records,listPurchaseRulesSettings:async()=>[]}}};
 let body:any;await GET(req,{setHeader(){},json(value:unknown){body=value;}}as any);
 assert.equal(body.rules.find((r:any)=>r.rule_key==="m").variant_id,"variant_m");
 assert.equal(body.rules.find((r:any)=>r.rule_key==="l").variant_id,"variant_l");
 assert.equal(body.rules.find((r:any)=>r.rule_key==="legacy").variant_id,null);
});
