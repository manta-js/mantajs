import assert from "node:assert/strict";
import test from "node:test";
import { createRequire } from "node:module";
import { fileURLToPath,pathToFileURL } from "node:url";
import { build,stop } from "esbuild";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {MemoryRouter,Routes,Route} from "react-router-dom";
const require=createRequire(import.meta.url);
declare global { var __csvPage: any; }
const built=await build({entryPoints:[fileURLToPath(new URL("../src/admin/routes/b2b/orders/@export/page.tsx",import.meta.url))],bundle:true,write:false,format:"esm",platform:"node",jsx:"automatic",plugins:[{name:"native-export-ports",setup(builder){
  builder.onResolve({filter:/^(react(?:\/jsx-runtime)?|react-router-dom)$/},args=>({path:pathToFileURL(require.resolve(args.path)).href,external:true}));
  builder.onResolve({filter:/^@medusajs\/ui$/},()=>({path:"ui",namespace:"port"}));
  builder.onResolve({filter:/^@medusajs\/dashboard\/hooks$/},()=>({path:"permission",namespace:"port"}));
  builder.onResolve({filter:/react-i18next/},()=>({path:"i18n",namespace:"port"}));
  builder.onResolve({filter:/commerce\/screens\.js$/},()=>({path:"sdk",namespace:"port"}));
  builder.onResolve({filter:/commerce\/screen$/},()=>({path:"screen",namespace:"port"}));
  builder.onResolve({filter:/use-order-sales-filter$/},()=>({path:"sales",namespace:"port"}));
  builder.onLoad({filter:/.*/,namespace:"port"},args=>({loader:"js",contents:args.path==="sdk"?'export const sdk={client:{fetch:async(path)=>{globalThis.__csvPage.paths.push(path);return new Response("CSV",{status:200,headers:{"content-type":"text/csv"}});}}};':args.path==="ui"?'import React from "react";const Child=({children})=>React.createElement("div",null,children);export const Drawer=Object.assign(Child,{Content:Child,Header:Child,Title:Child,Description:Child,Body:Child,Footer:Child});export const Text=Child;export const Button=props=>{if(props.children==="actions.export")globalThis.__csvPage.button=props;return null;};':args.path==="permission"?'export const PermissionGuard=({children})=>children;':args.path==="i18n"?'export const useTranslation=()=>({t:key=>key});':args.path==="sales"?'export const useOrderSalesContext=()=>globalThis.__csvPage.state;':'export const commerceScreen=()=>({Page:()=>null,handle:{}});'}));
}}]});
const {default:Page}=await import(`data:text/javascript;base64,${Buffer.from(built.outputFiles[0].text).toString("base64")}`);stop();
function render(url:string,state={context:{installed:true,user_id:"merchant"},loading:false,error:""} as any){
  globalThis.__csvPage={state,paths:[]};delete (globalThis as any).window;(globalThis as any).document={createElement:()=>({click(){}})};
  renderToStaticMarkup(React.createElement(MemoryRouter,{initialEntries:[url]},React.createElement(Routes,null,React.createElement(Route,{path:url.startsWith("/b2b/companies/")?"/b2b/companies/:id/export":"/b2b/orders/export",element:React.createElement(Page)}))));
  return globalThis.__csvPage;
}
test("public export action sends the visible native Orders filter, not a remembered directory selection",async()=>{
  const f=render("/b2b/orders/export?portfolio=mine&sales_representative_id=stale&q=Canvas&limit=20&offset=20");assert.equal(f.button.disabled,false);await f.button.onClick();const url=new URL(f.paths[0],"https://admin.test");assert.equal(url.searchParams.get("portfolio"),"mine");assert.equal(url.searchParams.get("sales_representative_id"),null);assert.equal(url.searchParams.get("q"),"Canvas");assert.equal(url.searchParams.has("limit"),false);assert.equal(url.searchParams.has("offset"),false);
});
test("public Company export preserves its Company but excludes global Sales preference",async()=>{
  const f=render("/b2b/companies/company_A/export?company_id=company_A&portfolio=mine&q=Canvas");await f.button.onClick();const url=new URL(f.paths[0],"https://admin.test");assert.equal(url.searchParams.get("company_id"),"company_A");assert.equal(url.searchParams.has("portfolio"),false);
});
test("an explicit unknown or mine selection cannot fall back to an unfiltered native export when Sales is absent",()=>{
  for(const selection of ["mine","unknown"]){const f=render(`/b2b/orders/export?portfolio=${selection}`,{context:null,loading:false,error:""});assert.equal(f.button.disabled,true);assert.deepEqual(f.paths,[]);}
});
