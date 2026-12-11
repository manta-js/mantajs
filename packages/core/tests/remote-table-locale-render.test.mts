// Actual @medusajs/ui native DOM. Thin wrappers capture its documented locale
// props; resources and host i18n lookup are fixtures, not a browser qualification.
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
const require=createRequire(import.meta.url);
const i18next=require("i18next");
const {TooltipProvider,createDataTableColumnHelper}=require("@medusajs/ui");
const uiPath=pathToFileURL(require.resolve("@medusajs/ui")).href;
const reactPath=pathToFileURL(require.resolve("react")).href;
declare global {var __remoteTableLocale:{i18n:any;empty:boolean;pagination?:Record<string,string>;toolbar?:Record<string,string>};}
const result=await build({
 entryPoints:[fileURLToPath(new URL("../src/admin/components/table.tsx",import.meta.url))],bundle:true,write:false,platform:"node",format:"esm",jsx:"automatic",
 plugins:[{name:"native-table-locale-contract",setup(builder){
  builder.onResolve({filter:/^file:\/\//},args=>({path:args.path,external:true}));
  builder.onResolve({filter:/^(react(?:\/jsx-runtime)?|react-router-dom)$/},args=>({path:pathToFileURL(require.resolve(args.path)).href,external:true}));
  builder.onResolve({filter:/^@medusajs\/ui$/},()=>({path:"ui",namespace:"boundary"}));
  builder.onResolve({filter:/^react-i18next$/},()=>({path:"i18n",namespace:"boundary"}));
  builder.onResolve({filter:/lib\/api$/},()=>({path:"resource",namespace:"boundary"}));
  builder.onResolve({filter:/lib\/sales-portfolio$/},()=>({path:"sales",namespace:"boundary"}));
  builder.onLoad({filter:/.*/,namespace:"boundary"},args=>({loader:"js",contents:
   args.path==="ui"?`import React from ${JSON.stringify(reactPath)};import * as native from ${JSON.stringify(uiPath)};export * from ${JSON.stringify(uiPath)};export const DataTable=Object.assign(props=>React.createElement(native.DataTable,props),native.DataTable,{Pagination:props=>{globalThis.__remoteTableLocale.pagination=props.translations;return React.createElement(native.DataTable.Pagination,props);},Toolbar:props=>{globalThis.__remoteTableLocale.toolbar=props.translations;return React.createElement(native.DataTable.Toolbar,props);}});`
   :args.path==="i18n"?'export const getI18n=()=>globalThis.__remoteTableLocale.i18n;export const useTranslation=()=>({t:globalThis.__remoteTableLocale.i18n.t.bind(globalThis.__remoteTableLocale.i18n)});'
   :args.path==="sales"?'export const hasPortfolioList=()=>false;export const useSalesPortfolio=()=>({loading:false});export const SalesPortfolioFilter=()=>null;export const salesPortfolioColumns=()=>[];'
   :'export const query=values=>new URLSearchParams(Object.entries(values).filter(([,v])=>v!==undefined)).toString();export const useResource=()=>({loading:false,refresh(){},data:{companies:globalThis.__remoteTableLocale.empty?[]:[{id:"one",name:"Company One"}],count:globalThis.__remoteTableLocale.empty?0:30}});'
  }));
 }}],
});
const {RemoteTable}=await import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString("base64")}`);stop();
const locales:Record<string,any>={};for(const lng of ["en","fr"]){const instance=i18next.createInstance();await instance.init({lng,resources,interpolation:{escapeValue:false}});locales[lng]=instance;}
function render(language:string,empty=false,explicitInvitation=false){
 globalThis.__remoteTableLocale={i18n:locales[language],empty};
 const t=(key:string)=>locales[language].t(`b2b.core.${key}`);
 const columns=[createDataTableColumnHelper().accessor("name",{header:t("company"),enableSorting:true})];
 return renderToStaticMarkup(React.createElement(MemoryRouter,null,React.createElement(TooltipProvider,null,React.createElement(RemoteTable,{
  path:"/admin/b2b/companies",collection:"companies",title:"Companies",columns,enableSorting:true,enableColumnVisibility:true,
  filters:[{id:"status",type:"radio",label:t("status"),options:[{label:t("active"),value:"active"}]}],
  ...(explicitInvitation?{emptyState:{heading:t("no_invitations_yet"),description:t("invitations_sent_by_merchants_or_company_members_will_appear_here")}}:{}),
 }))));
}
for(const language of ["en","fr"] as const)test(`${language}: native RemoteTable footer and supported toolbar controls receive host translations`,()=>{
 const html=render(language);
 const expected=language==="en"?{of:"of",results:"results",pages:"pages",prev:"Prev",next:"Next"}:{of:"sur",results:"résultats",pages:"pages",prev:"Précédent",next:"Suivant"};
 assert.deepEqual(globalThis.__remoteTableLocale.pagination,expected);
 assert.deepEqual(globalThis.__remoteTableLocale.toolbar,language==="en"?{clearAll:"Clear all",sort:"Sort",columns:"Columns"}:{clearAll:"Tout effacer",sort:"Trier",columns:"Colonnes"});
 assert.ok(html.includes(`10 ${expected.of} 30 ${expected.results}`));
 for(const label of [expected.prev,expected.next,language==="en"?"Company":"Entreprise"])assert.ok(html.includes(label),label);
 assert.ok(html.includes(expected.pages));
 if(language==="fr"){assert.ok(!html.includes("30 results"));assert.ok(!html.includes(">Prev<"));assert.ok(!html.includes(">Next<"));}
});
test("French generic empty copy is grammatical while explicit invitation copy retains precedence",()=>{
 const generic=render("fr",true);assert.ok(generic.includes("Aucun élément à afficher"));assert.ok(generic.includes("Les nouveaux éléments apparaîtront ici."));
 const invitations=render("fr",true,true);assert.ok(invitations.includes("Aucune invitation pour le moment"));assert.ok(invitations.includes("Les invitations envoyées par les marchands ou les membres de l’entreprise apparaîtront ici."));assert.ok(!invitations.includes("Aucun élément à afficher"));
 const english=render("en",true,true);assert.ok(english.includes("No invitations yet"));assert.ok(english.includes("Invitations sent by merchants or company members will appear here."));
});
