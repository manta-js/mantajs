import test from "node:test";
import assert from "node:assert/strict";
import { lotExamples, canSaveRule, ruleWriteBody, type AdminRule } from "../src/admin/routes/settings/purchase-rules/rule-form";
const rule: AdminRule = {rule_key:"rule_variant",name:"Glove M lot",kind:"quantity",product_id:"prod_glove",variant_id:"variant_m",currency_code:null,audience:"all_b2b",audience_ids:[],value:"2",version:0};
test("lot previews show independent variant multiples",()=>{
 assert.deepEqual(lotExamples("2"),["2","4","6"]);
 assert.deepEqual(lotExamples("32"),["32","64","96"]);
 assert.deepEqual(lotExamples(null),[]);
 assert.deepEqual(lotExamples("2.5"),[]);
 assert.deepEqual(lotExamples("0"),[]);
});
test("new quantity rules require a native variant while legacy inheritance stays editable",()=>{
 assert.equal(canSaveRule(rule,"Handling"),true);
 assert.equal(canSaveRule({...rule,variant_id:null},"Handling"),false);
 assert.equal(canSaveRule({...rule,variant_id:null,version:2},"Handling"),true);
 assert.equal(canSaveRule({...rule,value:"2.5"},"Handling"),false);
 assert.equal(canSaveRule({...rule,audience:"groups",audience_ids:[]},"Handling"),false);
});
test("writes retain variant identity and list targeting, amount policies remain amount-only",()=>{
 const body=ruleWriteBody({...rule,version:3,audience:"groups",audience_ids:["group_wholesale"]},"Handling","retry-key");
 assert.equal(body.variant_id,"variant_m");assert.equal(body.expected_version,3);assert.equal(body.value,"2");assert.deepEqual(body.audience_ids,["group_wholesale"]);
 const amount=ruleWriteBody({...rule,kind:"amount",currency_code:"eur",value:"100"},"Minimum","key-amount");
 assert.equal(amount.product_id,null);assert.equal(amount.variant_id,null);assert.equal(amount.currency_code,"eur");assert.equal(amount.value,"100");
});
