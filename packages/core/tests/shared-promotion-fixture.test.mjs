import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const ts=require('typescript');
const filename=process.env.SHARED_SEED_SOURCE || new URL('./integration/seed-shared-promotion-rules.ts',import.meta.url);
const source=readFileSync(filename,'utf8');
const compiled=ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText;
const module={exports:{}};
new Function('exports','require',compiled)(module.exports,(id)=>{
 assert.equal(id,'@medusajs/framework/utils');
 return {Modules:{PROMOTION:'promotion'},ContainerRegistrationKeys:{QUERY:'query',PG_CONNECTION:'sql'}};
});
const seed=module.exports.seedSharedPromotionRules;
async function exercise({reverse=false,duplicate=false,wrongChannel=false}={}) {
 const writes=[]; let rows;
 const container={resolve(name){
  if(name==='promotion') return {async createPromotions(input){
   // Public module may re-read in any order. Keep native DTO shape and values.
   rows=input.map((promotion,index)=>({id:index?'promo_personal':'promo_business',code:promotion.code,
    rules:promotion.rules.map((rule,i)=>({...rule,id:`rule_${index}_${i}`,values:rule.values.map(value=>({value}))})),
    application_method:{id:`method_${index}`,target_rules:[{id:`target_${index}`}],buy_rules:[{id:`buy_${index}`}]}}));
   const created=rows.map(({id,code})=>({id,code}));
   if(duplicate) created[1].code=created[0].code;
   return reverse?created.reverse():created;
  }};
  if(name==='query') return {async graph(input){
   assert.equal(input.entity,'promotion');
   assert.deepEqual(new Set(input.filters.id),new Set(['promo_business','promo_personal']));
   if(wrongChannel) rows[0].rules.find(rule=>rule.attribute==='commerce_type').values=[{value:'b2c'}];
   return {data:[...rows].reverse()};
  }};
  if(name==='sql') return {async transaction(fn){return fn(table=>({async insert(value){writes.push({table,...value});}}));}};
  throw new Error(`Unexpected dependency ${name}`);
 }};
 const result=await seed({container,companyId:'company_A',productId:'prod_A',regionId:'reg_A'});
 return {result,writes};
}
for(const reverse of [false,true]) test(`actual seed preserves exact code/channel identity with ${reverse?'reversed':'ordered'} native create DTOs`,async()=>{
 const {result,writes}=await exercise({reverse});
 assert.equal(result.shared_rule_fixture.business_promotion_id,'promo_business');
 assert.equal(result.shared_rule_fixture.personal_promotion_id,'promo_personal');
 assert.deepEqual(writes,[
  {table:'promotion_promotion_rule',promotion_id:'promo_personal',promotion_rule_id:'rule_0_2'},
  {table:'application_method_target_rules',application_method_id:'method_1',promotion_rule_id:'target_0'},
  {table:'application_method_buy_rules',application_method_id:'method_1',promotion_rule_id:'buy_0'},
 ]);
});
test('actual seed rejects ambiguous created codes before importing pivots',async()=>{
 await assert.rejects(exercise({duplicate:true}),/requires one promotion/);
});
test('actual seed rejects persisted channel drift before importing pivots',async()=>{
 await assert.rejects(exercise({wrongChannel:true}),/persisted segmentation mismatch/);
});
