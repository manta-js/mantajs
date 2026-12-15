import "reflect-metadata";
import { B2BExtensionRegistry } from "../src/extensions/registry";
import assert from "node:assert/strict";
import test from "node:test";
import { GET } from "../src/api/store/b2b/starter-capabilities/route";
import { readStarterCapabilities, starterCapabilities } from "../src/lib/starter-capabilities";
import { isPublicStoreBootstrap } from "../src/lib/store-access";
function scope(features: string[] = [], mode: string = "mixed", settings: Record<string,boolean> = {}, extensions = new B2BExtensionRegistry()) {
  const engine = { negotiationFeatures: new Set(features), listQuoteSettings: async()=>[settings] };
  return {resolve: (name:string)=>name==="b2b_core" ? {commerce:{mode},listCommerceSettings: async()=>[{mode:"obsolete"}], extensions} : engine} as any;
}
test("Core alone bootstraps existing backends without optional plugin imports or customer data",async()=>{
 let body:any;const headers:Record<string,string>={};
 await GET({scope:scope()} as any,{setHeader:(key:string,value:string)=>headers[key]=value,json:(value:unknown)=>body=value} as any);
 assert.deepEqual(body,{version:1,core:true,mode:"mixed",quotation:{installed:false,read:false,canInitiate:false},salesProposals:{installed:false,read:false,canInitiate:false},extensions:{}});
 assert.equal(headers["Cache-Control"],"private, no-store");assert.doesNotMatch(JSON.stringify(body),/customer_id|company_id|email|secret|token/);
});
test("Persisted mode and installed registry flags preserve reads when initiation is disabled",async()=>{
 const result=await readStarterCapabilities(scope(["quotation","sales-proposals"],"b2b_only",{customer_initiated:false,merchant_initiated:false}));
 assert.equal(result.mode,"b2b_only");assert.deepEqual(result.quotation,{installed:true,read:true,canInitiate:true});assert.deepEqual(result.salesProposals,{installed:true,read:true,canInitiate:true});
 const quotation=await readStarterCapabilities(scope(["quotation"],"mixed",{customer_initiated:true}));assert.equal(quotation.quotation.canInitiate,true);assert.equal(quotation.salesProposals.installed,false);
});
test("Runtime outages or invalid registry/settings fail instead of inventing absence",async()=>{
 await assert.rejects(readStarterCapabilities({resolve:()=>{throw Error("database unavailable")}} as any),/database unavailable/);
 await assert.rejects(readStarterCapabilities(scope([],"invalid")),/commerce.mode/);
 await assert.rejects(readStarterCapabilities({resolve:(name:string)=>name==="b2b_core"?{commerce:{mode:"mixed"},listCommerceSettings:async()=>[]}: {}} as any),/registry/);
 await assert.rejects(starterCapabilities(scope(),"mixed",{features:()=>({customer:true,merchant:false}),settings:async()=>{throw Error("settings unavailable")}}),/settings unavailable/);
 await assert.rejects(starterCapabilities(scope(),"mixed",{features:()=>({customer:"false",merchant:false}) as any,settings:async()=>({customer_initiated:true,merchant_initiated:true})}),/capabilities/);
});
test("Only the existing literal GET bootstrap is public; metadata does not widen resource guards",()=>{
 assert.equal(isPublicStoreBootstrap({method:"GET",originalUrl:"/store/b2b/starter-capabilities?fields=anything"}),true);
 for(const [method,url]of [["POST","/store/b2b/starter-capabilities"],["GET","/store/b2b/starter-capabilities/companies"],["GET","/store/b2b/%73tarter-capabilities"],["GET","/store/b2b/companies"]])assert.equal(isPublicStoreBootstrap({method,originalUrl:url}),false);
});

test("application capabilities retain optional plugin flags with the shared Core reader", async () => {
 const container=scope();let observed:unknown;
 const result=await starterCapabilities(container,"mixed",{
  features:()=>({customer:true,merchant:false}),
  settings:async()=>({customer_initiated:true,merchant_initiated:false}),
  addons:async value=>{observed=value;return {purchaseRules:{installed:true,canInitiate:true},companyCredit:{installed:true,canInitiate:false},bankTransfer:{installed:false,canInitiate:false}};},
 });
 assert.equal(observed,container);
 const addons:Record<string,unknown>=result;
 assert.deepEqual(addons.purchaseRules,{installed:true,canInitiate:true});
 assert.deepEqual(addons.companyCredit,{installed:true,canInitiate:false});
 assert.deepEqual(addons.bankTransfer,{installed:false,canInitiate:false});
 assert.equal(result.quotation.canInitiate,true);
});
test("an application addon outage is not represented as a successful partial capability response", async () => {
 await assert.rejects(starterCapabilities(scope(),"mixed",{
  features:()=>({customer:false,merchant:false}),
  settings:async()=>({customer_initiated:false,merchant_initiated:false}),
  addons:async()=>{throw Error("addon settings unavailable");},
 }),/addon settings unavailable/);
});

test("Core publishes registered extension availability without Company identity or optional imports", async()=>{
 const registry=new B2BExtensionRegistry().register({id:"lists",feature:{key:"lists",label:"Lists",isEnabled:()=>false}}).register({id:"approvals",feature:{key:"approvals",label:"Approvals",isEnabled:()=>true}});
 const result:any=await readStarterCapabilities(scope([],"mixed",{},registry));
 assert.deepEqual(result.extensions,{lists:{installed:true,read:true,canInitiate:false,enabled:false},approvals:{installed:true,read:true,canInitiate:true,enabled:true}});
 assert.doesNotMatch(JSON.stringify(result),/customer_id|company_id|token|email/);
 const failed=new B2BExtensionRegistry().register({id:"lists",feature:{key:"lists",label:"Lists",isEnabled:()=>{throw Error("settings unavailable")}}});
 await assert.rejects(readStarterCapabilities(scope([],"mixed",{},failed)),/settings unavailable/);
});
