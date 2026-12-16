// Actual Orders/Customers _DataTable DOM. Only HTTP resources and host i18n
// are fixtures; SSR does not qualify browser focus or backend authorization.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { build, stop } from "esbuild";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import importedResources from "../src/admin/i18n/index.ts";
// Match the existing Company draft test: Node CJS may wrap the Admin default
// export; product bundling consumes its language map directly.
const resources: typeof importedResources = Reflect.get(importedResources, "default") ?? importedResources;
const require=createRequire(import.meta.url);
const i18next=require("i18next");
const {TooltipProvider,createDataTableColumnHelper}=require("@medusajs/ui");
declare global {var __remoteTableLocale:{i18n:any;empty:boolean};}
const result=await build({
 entryPoints:[fileURLToPath(new URL("../src/admin/components/table.tsx",import.meta.url))],bundle:true,write:false,platform:"node",format:"esm",jsx:"automatic",
 banner:{js:`import {createRequire as createNodeRequire} from "node:module"; const require=createNodeRequire(${JSON.stringify(import.meta.url)});`},
 plugins:[{name:"native-table-locale-contract",setup(builder){
  builder.onResolve({filter:/^file:\/\//},args=>({path:args.path,external:true}));
  builder.onResolve({filter:/^(react(?:\/jsx-runtime)?|react-router-dom)$/},args=>({path:pathToFileURL(require.resolve(args.path)).href,external:true}));
  builder.onResolve({filter:/^(@medusajs\/ui|@medusajs\/icons)$/},args=>({path:args.kind==="require-call"?require.resolve(args.path):pathToFileURL(require.resolve(args.path)).href,external:true}));
  builder.onResolve({filter:/^@manta\/native-(data-table|use-data-table)$/},args=>({path:fileURLToPath(new URL(args.path.endsWith("use-data-table")?"../../dashboard/src/hooks/use-data-table.tsx":"../../dashboard/src/components/table/data-table/data-table.tsx",import.meta.url))}));
  builder.onResolve({filter:/commerce\/screens$/},()=>({path:fileURLToPath(new URL("../src/admin/commerce/native-remote-table.tsx.source",import.meta.url))}));
  builder.onLoad({filter:/native-remote-table\.tsx\.source$/},async args=>({contents:await readFile(args.path,"utf8"),loader:"tsx",resolveDir:fileURLToPath(new URL("../src/admin/commerce/",import.meta.url))}));
  builder.onResolve({filter:/^react-i18next$/},()=>({path:"i18n",namespace:"boundary"}));
  builder.onResolve({filter:/lib\/api$/},()=>({path:"resource",namespace:"boundary"}));
  builder.onResolve({filter:/lib\/sales-portfolio$/},()=>({path:"sales",namespace:"boundary"}));
  builder.onLoad({filter:/.*/,namespace:"boundary"},args=>({loader:"js",contents:
   args.path==="i18n"?'export const getI18n=()=>globalThis.__remoteTableLocale.i18n;export const useTranslation=()=>({t:globalThis.__remoteTableLocale.i18n.t.bind(globalThis.__remoteTableLocale.i18n),i18n:globalThis.__remoteTableLocale.i18n});'
   :args.path==="sales"?'export const accountManagerFilter=()=>[];export const hasPortfolioList=()=>false;export const useSalesPortfolio=()=>({loading:false});export const SalesPortfolioFilter=()=>null;export const salesPortfolioColumns=()=>[];'
   :'export const query=values=>new URLSearchParams(Object.entries(values).filter(([,v])=>v!==undefined)).toString();export const useResource=()=>({loading:false,refresh(){},data:{companies:globalThis.__remoteTableLocale.empty?[]:[{id:"one",name:"Company One"}],count:globalThis.__remoteTableLocale.empty?0:30}});'
  }));
 }}],
});
const {RemoteTable}=await import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString("base64")}`);stop();
const locales:Record<string,any>={};
for(const lng of ["en","fr"]){
 const native=JSON.parse(await readFile(new URL(`../../dashboard/src/i18n/translations/${lng}.json`,import.meta.url),"utf8"));
 const instance=i18next.createInstance();await instance.init({lng,resources:{[lng]:{translation:{...native,...resources[lng].translation}}},interpolation:{escapeValue:false}});locales[lng]=instance;
}
function render(language:string,empty=false,explicitInvitation=false,sorting: boolean | "empty" = true){
 globalThis.__remoteTableLocale={i18n:locales[language],empty};
 const t=(key:string)=>locales[language].t(`b2b.core.${key}`);
 const columns=[createDataTableColumnHelper().accessor("name",{header:t("company"),enableSorting:true})];
 return renderToStaticMarkup(React.createElement(MemoryRouter,null,React.createElement(TooltipProvider,null,React.createElement(RemoteTable,{
  path:"/admin/b2b/companies",collection:"companies",title:"Companies",columns,enableSorting:sorting === true,enableColumnVisibility:true,
  ...(sorting === "empty" ? {orderBy:[]} : {}),
  filters:[{id:"status",type:"radio",label:t("status"),options:[{label:t("active"),value:"active"}]}],
  ...(explicitInvitation?{emptyState:{heading:t("no_invitations_yet"),description:t("invitations_sent_by_merchants_or_company_members_will_appear_here")}}:{}),
 }))));
}
for(const language of ["en","fr"] as const)test(`${language}: actual native table renders filter left, search/sort right and a 20-item footer`,()=>{
 const html=render(language);
 const t=(key:string)=>locales[language].t(key);
 assert.equal((html.match(/<table/g)||[]).length,1);
 for(const label of [t("filters.addFilter"),t("general.search"),t("general.prev"),t("general.next"),t("general.pages")])assert.ok(html.includes(label),label);
 assert.ok(html.includes(`20 ${t("general.of")} 30 ${t("general.results")}`));
 assert.ok(html.includes('aria-haspopup="menu"'),"native sort/filter menu present");
 assert.ok(!html.includes(`>${language==="fr"?"Colonnes":"Columns"}<`));
 assert.ok(!html.includes("general.search"));
});
test("French generic empty copy is grammatical while explicit invitation copy retains precedence",()=>{
 const generic=render("fr",true);assert.ok(generic.includes("Aucun élément à afficher"));assert.ok(generic.includes("Les nouveaux éléments apparaîtront ici."));
 const invitations=render("fr",true,true);assert.ok(invitations.includes("Aucune invitation pour le moment"));assert.ok(invitations.includes("Les invitations envoyées par les marchands ou les membres de l’entreprise apparaîtront ici."));assert.ok(!invitations.includes("Aucun élément à afficher"));
 const english=render("en",true,true);assert.ok(english.includes("No invitations yet"));assert.ok(english.includes("Invitations sent by merchants or company members will appear here."));
});


for (const sorting of [false,"empty"] as const) test(`native RemoteTable omits the sort trigger when sorting is ${sorting === false ? "disabled" : "explicitly empty"}`,()=>{
 const html=render("en",false,false,sorting);
 assert.equal((html.match(/<table/g)||[]).length,1);
 assert.ok(html.includes('type="search"'),"native Search must remain available");
 assert.ok(html.includes("Add filter"),"native filter control must remain available");
 assert.ok(!html.includes('aria-haspopup="menu"'),"no empty native Sort menu must be mounted");
});
