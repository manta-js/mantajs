import assert from "node:assert/strict";
import test from "node:test";
import { companyDraftManagement } from "../src/lib/draft-management";
function scope(link?:string,management?:Record<string,unknown>){
 return {
  hasRegistration:(key:string)=>key==="b2b_draft_owner"&&!!management,
  resolve:(key:string)=>{
   if(key==="__pg_connection__")return {raw:async(sql:string,params:string[])=>{
     assert.match(sql,/b2b_draft_delegation/)
     assert.deepEqual(params,["draft"])
     return {rows:link?[{owner:link,reference:"reference"}]:[]}
   }}
   if(key==="b2b_draft_owner")return {id:"owner",management:async(_:unknown,draft:string,company:string)=>{
    assert.equal(draft,"draft")
    assert.equal(company,"company")
    return management
   }}
   throw Error("Unexpected dependency "+key)
  }
 } as any
}
test("a draft owner can allow native edits before sharing",async()=>{
 const state={sharing_enabled:true,bound:true,locked:false,path:"/company/offers/a"}
 assert.deepEqual(await companyDraftManagement(scope("owner",state),"draft","company"),state)
})
test("missing, foreign and inconsistent owner bindings are locked without disclosing a link",async()=>{
 for(const container of [scope("owner"),scope("foreign",{bound:true,path:"/private"}),scope("owner",{sharing_enabled:true})])
   assert.deepEqual(await companyDraftManagement(container,"draft","company"),{bound:true,locked:true})
})
test("an unbound draft works without any plugin",async()=>{
 assert.equal(await companyDraftManagement(scope(),"draft","company"),undefined)
 assert.deepEqual(await companyDraftManagement(scope(undefined,{sharing_enabled:true}),"draft","company"),{sharing_enabled:true})
})
