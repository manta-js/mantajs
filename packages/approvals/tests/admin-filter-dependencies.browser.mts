/** Native Medusa Admin components against controlled HTTP fixtures.
 * This does not qualify a connected backend, checkout or Buyer decision. */
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { createRequire } from "node:module";
import { build, stop } from "esbuild";
import { compile } from "@tailwindcss/node";
import { Scanner } from "@tailwindcss/oxide";
import { chromium } from "playwright";
assert.ok(process.env.APPROVAL_CHROMIUM); assert.ok(process.env.APPROVAL_UI_PROOF_DIR);
const proof = process.env.APPROVAL_UI_PROOF_DIR; await mkdir(proof, { recursive: true });
const root = resolve(import.meta.dirname, ".."); const require = createRequire(import.meta.url);
const dashboard = dirname(require.resolve("@medusajs/dashboard/package.json"));
const entry = `import React from "react";import{createRoot}from"react-dom/client";import{BrowserRouter,Routes,Route}from"react-router-dom";import{PermissionsProvider}from"@medusajs/dashboard/hooks";import{TooltipProvider,Toaster}from"@medusajs/ui";import i18next from"i18next";import{initReactI18next}from"react-i18next";import List from ${JSON.stringify(resolve(root,"src/admin/routes/b2b/approvals/page.tsx"))};import Detail from ${JSON.stringify(resolve(root,"src/admin/routes/b2b/approvals/[id]/page.tsx"))};import Settings from ${JSON.stringify(resolve(root,"src/admin/routes/settings/approvals/page.tsx"))};i18next.use(initReactI18next).init({lng:new URLSearchParams(location.search).get("lang")||"en",fallbackLng:"en",resources:{},interpolation:{escapeValue:false}}).then(()=>createRoot(document.getElementById("root")).render(<BrowserRouter><PermissionsProvider policy={{permissions:new URLSearchParams(location.search).get("mode")==="none"?[]:new URLSearchParams(location.search).get("mode")==="reader"?["b2b_company:read"]:["b2b_company:read","b2b_company:update"]}}><TooltipProvider><main className="mx-auto max-w-6xl p-8"><Routes><Route path="/b2b/approvals" element={<List/>}/><Route path="/b2b/approvals/:id" element={<Detail/>}/><Route path="/settings/approvals" element={<Settings/>}/></Routes></main><Toaster/></TooltipProvider></PermissionsProvider></BrowserRouter>));`;
const bundle=await build({stdin:{contents:entry,loader:"tsx",resolveDir:root},bundle:true,write:false,format:"iife",platform:"browser",jsx:"automatic",define:{__BACKEND_URL__:'"/"',__AUTH_TYPE__:'"session"',__JWT_TOKEN_STORAGE_KEY__:'"medusa_auth_token"',__BASE__:'"/"'}});stop();
const compiler=await compile('@import "tailwindcss"; @import "@medusajs/ui-preset/theme.css";',{base:root,onDependency(){}});
const scanner=new Scanner({sources:[{base:resolve(root,"src/admin"),pattern:"**/*.{ts,tsx}",negated:false},{base:resolve(dirname(require.resolve("@medusajs/ui")),"../.."),pattern:"dist/**/*.{js,mjs}",negated:false},{base:dashboard,pattern:"dist/**/*.mjs",negated:false}]});
const css=await readFile(resolve(dashboard,"dist/app.css"),"utf8")+compiler.build([...new Set([...scanner.scan(),...scanner.scanFiles([{content:entry,extension:"tsx"}])])]);
const requests=Array.from({length:41},(_,i)=>({id:`appr_${String(i).padStart(2,"0")}`,company_id:i%2?"company_atlas":"company_rivage",company:{id:i%2?"company_atlas":"company_rivage",name:i%2?"Atelier Atlas":"Atelier Rivage"},buyer_id:"buyer_louis",buyer:{id:"buyer_louis",first_name:"Louis",last_name:"Robert"},customer_id:"customer_louis",cart_id:`cart_${i}`,amount:i===40?"9007199254740993.01":"250.25",currency_code:"eur",period:"2026-12",policy_limit:"500.12345678901234567890",policy_version:2,status:i===39?"approved":"pending",type:"admin",snapshot:{items:[{id:"item_glove",variant_id:"variant_glove",title:"Work glove",variant_title:"Size M",variant_sku:"GLV-M",quantity:2,unit_price:"125.125"}],currency_code:"eur",total:"250.25"},snapshot_hash:"synthetic_hash",handled_by:i===39?"buyer_camille":null,handled_at:i===39?"2026-12-13T01:00:00Z":null,handled_by_buyer:i===39?{id:"buyer_camille",first_name:"Camille",last_name:"Martin"}:null,invalidated_by:null,invalidated_at:null,reservation_id:null,consumed_order_id:null,created_at:"2026-12-13T00:00:00Z",updated_at:"2026-12-13T00:00:00Z"}));
const policies=[{id:"policy_louis",company_id:"company_rivage",buyer_id:"buyer_louis",currency_code:"eur",buyer:{id:"buyer_louis",first_name:"Louis",last_name:"Robert",role:"employee",active:true},limit:"500.12345678901234567890",version:2,created_at:"2026-12-13T00:00:00Z",updated_at:"2026-12-13T00:00:00Z"}];
policies.push({...policies[0],id:"policy_former_admin",buyer_id:"buyer_camille",buyer:{id:"buyer_camille",first_name:"Camille",last_name:"Martin",role:"admin",active:true},limit:"100.00"},{...policies[0],id:"policy_inactive",buyer_id:"buyer_inactive",buyer:{id:"buyer_inactive",first_name:"Luc",last_name:"Moreau",role:"employee",active:false},limit:"200.00"});
const queries:string[]=[];const mutations:{path:string;body:Record<string,unknown>}[]=[];const checks:string[]=[];let failList=false,failSave=false;
const server=createServer(async(req,res)=>{const u=new URL(req.url??"/","http://localhost");const json=(v:unknown,status=200)=>{res.writeHead(status,{"content-type":"application/json"});res.end(JSON.stringify(v));};
 try{
 if(u.pathname==="/app.js"){res.writeHead(200,{"content-type":"text/javascript"});res.end(bundle.outputFiles[0].text);return;}if(u.pathname==="/admin.css"){res.writeHead(200,{"content-type":"text/css"});res.end(css);return;}
 if(/^\/(?:Inter|Roboto)[a-zA-Z0-9._-]+\.ttf$/.test(u.pathname)){res.end(await readFile(resolve(dashboard,"dist",u.pathname.slice(1))));return;}
 if(!u.pathname.startsWith("/admin/")){res.writeHead(200,{"content-type":"text/html"});res.end('<!doctype html><html><head><meta charset="utf-8"><link rel="stylesheet" href="/admin.css"></head><body><div id="root"></div><script src="/app.js"></script></body></html>');return;}
 if(req.method==="GET")queries.push(u.pathname+u.search);
 if(u.pathname==="/admin/b2b/companies"){json({companies:[{id:"company_rivage",name:"Atelier Rivage"}],count:1});return;}
 if(u.pathname==="/admin/b2b/companies/company_rivage"){json({company:{id:"company_rivage",name:"Atelier Rivage"}});return;}
 if(u.pathname==="/admin/b2b/companies/company_rivage/buyers"){json({buyers:[{id:"buyer_louis",buyer_id:"buyer_louis",role:"employee",active:true,customer:{id:"customer_louis",first_name:"Louis",last_name:"Robert"}},{id:"buyer_camille",buyer_id:"buyer_camille",role:"admin",active:true,customer:{id:"customer_camille",first_name:"Camille",last_name:"Martin"}}],count:2});return;}
 if(u.pathname==="/admin/currencies"){json({currencies:[{code:"eur",symbol:"€",name:"Euro"},{code:"usd",symbol:"$",name:"US Dollar"}],count:2});return;}
 if(u.pathname.endsWith("/approval-policies")){
 if(req.method==="POST"){let body="";for await(const chunk of req)body+=chunk;const value=JSON.parse(body);mutations.push({path:u.pathname,body:value});if(failSave){json({message:"Policy save failed"},500);return;}Object.assign(policies[0],value);json(value);return;}
 json({policies,count:policies.length,limit:20,offset:0});return;}
 if(u.pathname==="/admin/approvals"){
 if(failList){json({message:"Approval listing unavailable"},503);return;}
 const rows=requests.filter(r=>(!u.searchParams.get("company_id")||r.company_id===u.searchParams.get("company_id"))&&(!u.searchParams.get("status")||r.status===u.searchParams.get("status"))&&(!u.searchParams.get("buyer_id")||r.buyer_id===u.searchParams.get("buyer_id"))&&(!u.searchParams.get("q")||r.id.includes(u.searchParams.get("q")!)));
 const offset=Number(u.searchParams.get("offset")||0);json({approvals:rows.slice(offset,offset+20),count:rows.length,limit:20,offset});return;}
 const id=u.pathname.match(/^\/admin\/approvals\/([^/]+)$/)?.[1];if(id){const approval=requests.find(r=>r.id===id);if(!approval){json({message:"Approval not found"},404);return;}json({approval,activity:[{type:"requested",at:approval.created_at,actor:approval.buyer},{type:"approved",at:approval.handled_at,actor:approval.handled_by_buyer}].filter(a=>a.at),notifications:[{event:"approval.requested",status:"sent"}]});return;}
 json({message:"Unknown fixture route"},404);
 }catch(error){json({message:String(error)},500);}});
await new Promise<void>(resolve=>server.listen(0,"127.0.0.1",resolve));const address=server.address();assert.ok(address&&typeof address!=="string");const origin=`http://127.0.0.1:${address.port}`;
const browser=await chromium.launch({executablePath:process.env.APPROVAL_CHROMIUM,headless:true,args:["--no-sandbox","--disable-dev-shm-usage","--disable-gpu"]});const page=await browser.newPage({viewport:{width:1440,height:1000}});const errors:string[]=[];page.on("pageerror",e=>errors.push(e.stack||e.message));page.on("console",message=>{if(message.type()==="error")errors.push(message.text());});
try{
 await page.goto(`${origin}/b2b/approvals?company_id=company_rivage&buyer_id=buyer_louis`);
 await page.getByText("appr_00",{exact:true}).waitFor();
 const clearResponse=page.waitForResponse(response=>new URL(response.url()).pathname==="/admin/approvals"&&!new URL(response.url()).searchParams.has("company_id")&&!new URL(response.url()).searchParams.has("buyer_id"));
 const [cleared]=await Promise.all([clearResponse,page.getByRole("button",{name:"Clear all",exact:true}).click()]);
 assert.equal((await cleared.json()).count,41);
 await page.getByText("appr_01",{exact:true}).waitFor();
 await page.waitForFunction(()=>document.querySelectorAll("tbody tr").length===20);
 assert.equal(await page.getByRole("heading",{name:"Approvals",exact:true}).count(),1);
 assert.equal(new URL(page.url()).searchParams.has("company_id"),false);
 assert.equal(new URL(page.url()).searchParams.has("buyer_id"),false);
 assert.deepEqual(errors,[]);
 checks.push("Clear all removes Company and Buyer, reloads the actual component directory and leaves it rendered");
 await page.getByRole("button",{name:"Add filter",exact:true}).click();
 assert.equal(await page.getByRole("menuitem",{name:"Buyer",exact:true}).getAttribute("aria-disabled"),"true");
 assert.notEqual(await page.getByRole("menuitem",{name:"Company",exact:true}).getAttribute("aria-disabled"),"true");
 checks.push("Buyer remains visible but natively disabled without Company; Company remains selectable");
 await page.getByRole("menuitem",{name:"Company",exact:true}).click();
 await page.getByRole("combobox",{name:"Company",exact:true}).fill("Rivage");
 await page.getByRole("option",{name:"Atelier Rivage",exact:true}).click();
 await page.waitForURL(/company_id=company_rivage/);await page.keyboard.press("Escape");
 await page.getByRole("button",{name:"Add filter",exact:true}).click();
 assert.notEqual(await page.getByRole("menuitem",{name:"Buyer",exact:true}).getAttribute("aria-disabled"),"true");
 await page.getByRole("menuitem",{name:"Buyer",exact:true}).click();
 await page.getByRole("combobox",{name:"Buyer",exact:true}).fill("Louis");
 await page.getByRole("option",{name:"Louis Robert",exact:true}).click();
 await page.waitForURL(/buyer_id=buyer_louis/);await page.keyboard.press("Escape");
 assert.ok(queries.some(q=>q.startsWith("/admin/b2b/companies?")&&q.includes("limit=20")&&q.includes("q=Rivage")));
 assert.ok(queries.some(q=>q.startsWith("/admin/b2b/companies/company_rivage/buyers?")&&q.includes("limit=20")&&q.includes("q=Louis")));
 checks.push("Selecting Company enables Buyer and retains bounded asynchronous directory searches");

 const companyChip=page.getByRole("button",{name:"Atelier Rivage",exact:true});await companyChip.waitFor();
 const removeResponse=page.waitForResponse(response=>new URL(response.url()).pathname==="/admin/approvals"&&!new URL(response.url()).searchParams.has("company_id")&&!new URL(response.url()).searchParams.has("buyer_id"));
 const [removed]=await Promise.all([removeResponse,companyChip.locator("..").getByRole("button").last().click()]);
 assert.equal((await removed.json()).count,41);await page.getByText("appr_01",{exact:true}).waitFor();
 assert.equal(new URL(page.url()).searchParams.has("buyer_id"),false);assert.equal(new URL(page.url()).searchParams.has("company_id"),false);
 assert.equal(await page.locator("tbody tr").count(),20);assert.deepEqual(errors,[]);
 checks.push("Removing Company also removes Buyer and leaves the refreshed twenty-row directory rendered");
 await page.screenshot({path:resolve(proof,"APPROVAL_CLEAR_STABLE.png"),fullPage:true});


 assert.deepEqual(errors,[]);await writeFile(resolve(proof,"BROWSER_RESULT.json"),JSON.stringify({status:"passed",browser_version:browser.version(),checks,mutations,queries,fixture:"real native Medusa components with controlled HTTP fixtures; no backend acceptance",page_errors:errors},null,2));
}catch(error){await page.screenshot({path:resolve(proof,"BROWSER_FAILURE.png"),fullPage:true}).catch(()=>undefined);await writeFile(resolve(proof,"BROWSER_FAILURE.html"),await page.content());await writeFile(resolve(proof,"BROWSER_RESULT.json"),JSON.stringify({status:"failed",checks,mutations,queries,page_errors:errors,error:String(error)},null,2));throw error;}finally{await browser.close();await new Promise<void>(resolve=>server.close(()=>resolve()));}
