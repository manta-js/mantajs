// Real Company identity components, native badges/tooltips and authored locales.
// Permissions and the host's i18n lookup are fixtures, not a backend RBAC test.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import test from "node:test";
import { build, stop } from "esbuild";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import importedResources from "../src/admin/i18n/index.ts";
// Match the existing Company draft test: Node CJS may wrap the Admin default
// export; product bundling consumes its language map directly.
const resources: typeof importedResources = Reflect.get(importedResources, "default") ?? importedResources;
const require = createRequire(import.meta.url);
const i18next = require("i18next");
const { TooltipProvider } = require("@medusajs/ui");
declare global { var __companySuspension: { read: boolean; i18n: any }; }
const result = await build({
 entryPoints:[fileURLToPath(new URL("../src/admin/commerce/buyer-company-identity.tsx",import.meta.url))],
 bundle:true,write:false,platform:"node",format:"esm",jsx:"automatic",
 plugins:[{name:"host-identity-context",setup(builder){
  builder.onResolve({filter:/^(react(?:\/jsx-runtime)?|react-router-dom|@medusajs\/ui)$/},args=>({path:pathToFileURL(require.resolve(args.path)).href,external:true}));
  builder.onResolve({filter:/^@medusajs\/dashboard\/hooks$/},()=>({path:"permissions",namespace:"boundary"}));
  builder.onResolve({filter:/^react-i18next$/},()=>({path:"translation",namespace:"boundary"}));
  builder.onLoad({filter:/.*/,namespace:"boundary"},args=>({loader:"js",contents:args.path==="permissions"
   ? 'export const usePermissions=()=>({hasPermission: permission=>{if(permission!=="b2b_company:read")throw Error("Unexpected permission");return globalThis.__companySuspension.read;}});'
   : 'export const getI18n=()=>globalThis.__companySuspension.i18n;export const useTranslation=()=>({t:globalThis.__companySuspension.i18n.t.bind(globalThis.__companySuspension.i18n)});'
  }));
 }}],
});
const view=await import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString("base64")}`);stop();
const locales: Record<string, any> = {};
for(const lng of ["en","fr"]){const instance=i18next.createInstance();await instance.init({lng,resources,interpolation:{escapeValue:false}});locales[lng]=instance;}
const company=(id:string,status="active",active=true,available=true)=>({buyer_id:`buyer_${id}`,company_id:id,name:`Company ${id}`,status,active,available});
function render(component:string,companies:unknown[],language:string,read=true){
 globalThis.__companySuspension={read,i18n:locales[language]};
 return renderToStaticMarkup(React.createElement(MemoryRouter,null,React.createElement(TooltipProvider,null,React.createElement(view[component],{customer:{id:"buyer",has_account:true,b2b_companies:companies}}))));
}
function cells(html:string,rowName:string){const row=html.match(/<tr\b[^>]*>[\s\S]*?<\/tr>/g)?.find(row=>row.includes(rowName));assert.ok(row,rowName);return row.match(/<td\b[^>]*>[\s\S]*?<\/td>/g) || [];}
for(const language of ["en","fr"] as const){
 test(`${language}: compact directory counts active Company memberships without a global status`,()=>{
  const html=render("BuyerCompaniesCell",[company("first"),company("hidden","suspended"),company("inactive","suspended",false)],language);
  assert.ok(html.includes("Company first"));assert.ok(html.includes("+1"));
  assert.ok(!html.includes("Company hidden"));assert.ok(!html.includes("Company inactive"));
  assert.ok(!html.includes(language==="en"?"1 suspended":"1 suspendue"));

  assert.ok(!html.includes(language==="en"?"Inactive":"Inactif"),"Company suspension does not label the Buyer account or membership inactive");
 });
 test(`${language}: Buyer profile renders each Company's role and leaves missing roles unassigned`,()=>{
  const html=render("BuyerCompaniesSection",[
   {...company("first"),role:"admin"},
   {...company("second"),role:"member"},
   company("missing"),
   {...company("unknown"),role:"unrecognized"},
  ],language);
  assert.ok(html.includes(language==="en"?"Role":"Rôle"));
  assert.match(cells(html,"Company first")[3],/>Admin<\/td>/);
  assert.ok(cells(html,"Company second")[3].includes(language==="en"?"Member":"Membre"));
  for(const name of ["Company missing","Company unknown"])
   assert.match(cells(html,name)[3],/>—<\/td>/);
  assert.ok(!html.includes("<select"),"Role is read-only on the Buyer profile");
 });
 test(`${language}: profile separates suspended Company status from active or inactive Buyer access`,()=>{
  const html=render("BuyerCompaniesSection",[company("suspended","suspended"),company("historical","suspended",false)],language);
  assert.ok(html.includes(language==="en"?"Company status":"Statut de l’entreprise"));
  assert.ok(html.includes(language==="en"?"Buyer access":"Accès de l’acheteur"));
  const activeMembership=cells(html,"Company suspended"),inactiveMembership=cells(html,"Company historical");
  assert.equal(activeMembership.length,4);assert.ok(activeMembership[1].includes(language==="en"?"Suspended":"Suspendue"));
  assert.ok(activeMembership[2].includes(language==="en"?"Active":"Actif"));
  assert.ok(inactiveMembership[1].includes(language==="en"?"Suspended":"Suspendue"));
  assert.ok(inactiveMembership[2].includes(language==="en"?"Revoked":"Révoqué"));
 });
 test(`${language}: suspended plural, unavailable Company and denied navigation preserve the existing directory rules`,()=>{
  const suspended=render("BuyerCompaniesCell",[company("one","suspended"),company("two","suspended")],language,false);
  assert.ok(suspended.includes("+1"));assert.ok(!suspended.includes(language==="en"?"2 suspended":"2 suspendues"));
  assert.ok(!suspended.includes('href="/b2b/companies/'));
  const unavailable=company("unavailable","suspended",true,false);
  for(const component of ["BuyerCompaniesCell","BuyerCompaniesSection"]){
   const html=render(component,[unavailable],language);
   assert.ok(html.includes(language==="en"?"Company unavailable":"Entreprise indisponible"));
   assert.ok(!html.includes('href="/b2b/companies/'));assert.ok(!html.includes("Company unavailable</a>"));
   assert.ok(!html.includes(language==="en"?"Suspended":"Suspendue"));
   if(component==="BuyerCompaniesSection"){
    const status=cells(html,language==="en"?"Company unavailable":"Entreprise indisponible")[1];
    assert.ok(!status.includes("Active"),"unavailable identity never borrows its fallback active Company status");
   }
  }
  const noActive=render("BuyerCompaniesCell",[company("inactive","suspended",false)],language);
  assert.ok(!noActive.includes("Company inactive"));assert.ok(!noActive.includes(language==="en"?"Suspended":"Suspendue"));
 });
}
