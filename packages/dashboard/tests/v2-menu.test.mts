import test from "node:test"
import assert from "node:assert/strict"
import {placeCommerceSettings} from "../src/lib/commerce-space/settings-navigation.ts"
import {buildCommerceMenu,isOwnedMenuPath} from "../src/lib/commerce-space/space.ts"

test("suite settings share the B2B section without changing native commerce or other plugins",()=>{
 const general=[{to:"/settings/store"},{to:"/settings/regions"}]
 const extensions=[{to:"/settings/lists"},{to:"/settings/approvals"},{to:"/settings/purchase-rules"},{to:"/settings/b2b/company-credit"},{to:"/settings/bank-transfer"},{to:"/settings/announcements"}]
 const result=placeCommerceSettings(general,extensions)
 assert.deepEqual(result.general,general)
 assert.deepEqual(result.b2b.map(row=>row.to),["/settings/lists","/settings/approvals","/settings/purchase-rules","/settings/b2b/company-credit"])
 assert.deepEqual(result.extensions.map(row=>row.to),["/settings/bank-transfer","/settings/announcements"])
 assert.deepEqual(placeCommerceSettings(general,[]).b2b,[])
})
test("Approvals appears only when registered in the Company context, with one owned menu link",()=>{
 for(const mode of ["mixed","b2b_only"] as const){
  const menu=buildCommerceMenu(mode,{b2b:true,extensionRoutes:["/b2b/companies","/b2b/approvals"]})
  assert.deepEqual(menu.find(section=>section.id==="b2b")?.links.find(link=>link.to==="/b2b/approvals"),{label:"b2b.menu.approvals",to:"/b2b/approvals",icon:"approvals"})
  const absent=buildCommerceMenu(mode,{b2b:true,extensionRoutes:["/b2b/companies"]})
  assert.equal(absent.flatMap(section=>section.links).some(link=>link.to==="/b2b/approvals"),false)
 }
 assert.equal(isOwnedMenuPath("/b2b/approvals"),true)
 assert.equal(isOwnedMenuPath("/lists"),false)
})
