import test from "node:test";
import assert from "node:assert/strict";
import {buildCommerceMenu,isOwnedMenuPath} from "../src/lib/commerce-space/space.ts";
const routes=["/b2b/orders","/b2b/sales-proposals","/b2b/carts","/b2b/companies","/b2b/buyers","/b2b/company-groups","/company-credits","/company-lists","/product-lists","/b2b/payments","/bank-transfers","/settings/purchase-rules","/b2b/approvals"];
for(const mode of ["mixed","b2b_only"] as const)test(`purchasing navigation in ${mode} keeps operations and Company resources together`,()=>{
 const sections=buildCommerceMenu(mode,{b2b:true,extensionRoutes:routes});const b2b=sections.find(x=>x.id==="b2b")!;
 assert.deepEqual(b2b.links.slice(0,3).map(x=>x.to),["/b2b/orders","/b2b/sales-proposals","/b2b/carts"]);
 assert.deepEqual(b2b.links.find(x=>x.to==="/b2b/companies")!.items!.map(x=>x.to),["/b2b/company-groups","/company-credits","/company-lists"]);
 assert.deepEqual(b2b.links.find(x=>x.to==="/b2b/payments")!.items!.map(x=>x.to),["/bank-transfers?context=company"]);
 assert.equal(b2b.links.at(-1)?.to,"/b2b/approvals");
 assert.ok(sections.find(x=>x.id==="catalog")!.links.some(x=>x.to==="/product-lists"));
 assert.ok(b2b.links.some(x=>x.to==="/settings/purchase-rules"));
 assert.equal(b2b.links.some(x=>x.to==="/company-credits"),false);
});
test("owned optional links have one menu location, only when registered",()=>{
 for(const path of ["/company-credits","/company-lists","/product-lists","/bank-transfers","/settings/purchase-rules"])assert.equal(isOwnedMenuPath(path),false,path);
 const sections=buildCommerceMenu("mixed",{b2b:true,extensionRoutes:["/b2b/companies"]});
 const paths=sections.flatMap(x=>x.links.flatMap(y=>[y.to,...(y.items??[]).map(z=>z.to)]));
 for(const path of ["/company-credits","/company-lists","/product-lists","/bank-transfers"])assert.equal(paths.includes(path),false);
});
