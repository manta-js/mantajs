import test from 'node:test';
import assert from 'node:assert/strict';
import {exportComposition} from '../application/apps/backend/src/scripts/export-composition.ts';
function fixture(rows={}) {
 const calls=[];
 const services={
  b2b_core:{listCommerceSettings:async()=>[{mode:'b2b_only',email:'private@example.test'}]},
  b2b_proposition_management:{negotiationFeatures:new Set(['quotation','sales-proposals']),listQuoteSettings:async()=>[{customer_initiated:false,merchant_initiated:true}]},
  lists:{listListsSettings:async()=>[{enabled:true,personal_enabled:false,company_enabled:true,templates_enabled:false}]},
  companyCredit:{listCompanyCreditSettings:async()=>[{enabled:false,secret:'never export'}]},
  purchase_rules:{listPurchaseRulesSettings:async()=>[{enabled:false}]},
  ...rows,
 };
 const scope={
  hasRegistration:name=>Object.hasOwn(services,name),
  resolve(name){
   calls.push(name);
   return new Proxy(services[name],{
    get(target,key){
     if(/create|update|delete|set/.test(String(key)))throw new Error('writes forbidden');
     return target[key];
    },
   });
  },
 };
 return {calls,scope};
}
test('export preserves legacy OFF choices without writes or sensitive fields',async()=>{
 const {scope}=fixture();
 const result=await exportComposition(scope);
 assert.equal(result.mode,'b2b_only');
 assert.deepEqual(result.plugins,['sales-proposals','lists']);
 assert.deepEqual(result.options.lists,{personal_enabled:false,company_enabled:true,templates_enabled:false});
 assert.doesNotMatch(JSON.stringify(result),/private@example|never export|secret/);
});
test('absence is omitted, registered read failures propagate instead of suggesting enablement',async()=>{
 assert.deepEqual(await exportComposition({hasRegistration:()=>false,resolve:()=>{throw new Error('absent')}}),{mode:'b2c',plugins:[],options:{}});
 const {scope}=fixture({companyCredit:{listCompanyCreditSettings:async()=>{throw new Error('legacy read unavailable')}}});
 await assert.rejects(exportComposition(scope),/legacy read unavailable/);
});
test('a single plugin keeps both legacy entry points without enabling assistance',async()=>{
 const {scope}=fixture({b2b_proposition_management:{negotiationFeatures:new Set(['quotation','sales-proposals']),listQuoteSettings:async()=>[]}});
 const result=await exportComposition(scope);
 assert.deepEqual(result.plugins,['sales-proposals','lists']);
 assert.deepEqual(result.options['sales-proposals'],{merchant:true,quote:true});
});
test('current settings report assistance independently from quote requests',async()=>{
 const {scope}=fixture({b2b_draft_owner:{id:'sales_proposals',capabilities:()=>({merchant:true,canInitiate:false,assistance:true,messages:true,changes:false})}});
 const result=await exportComposition(scope);
 assert.deepEqual(result.options['sales-proposals'],{merchant:true,quote:false,assistance:true,messages:true,changes:false});
});
