import {readFileSync,readdirSync} from "node:fs"
import {join} from "node:path"
import {test} from "node:test"
import assert from "node:assert/strict"

test("Admin routes use the sales proposal API only",()=>{
 const root=join(import.meta.dirname,"../src/admin")
 const old=readdirSync(root,{recursive:true,encoding:"utf8"}).filter(path=>/\.tsx?$/.test(path)&&/quote-requests|\/propositions\/|\/negotiations\/|\/cart-transfers/.test(readFileSync(join(root,path),"utf8")))
 assert.deepEqual(old,[])
})
test("the proposal list uses standard filters and keeps private drafts in their own menu",()=>{
 const list=readFileSync(join(import.meta.dirname,"../src/admin/shared/components/negotiation-list.tsx"),"utf8")
 assert.doesNotMatch(list,/<Tabs|value="drafts"|id: "intent"|accessor\("intent"/)
 for(const name of ["expected_actor","origin","status","view"])assert.ok(list.includes('id: "'+name+'"'))
})
