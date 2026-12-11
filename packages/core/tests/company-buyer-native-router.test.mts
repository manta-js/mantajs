import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import test from "node:test";
import { build, stop } from "esbuild";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter, Routes, Route } from "react-router-dom";
const require=createRequire(import.meta.url);
declare global { var __companyBuyerRouteMutation: ((input:{email:string})=>Promise<unknown>) | undefined; }
const built=await build({entryPoints:[fileURLToPath(new URL("../src/admin/commerce/use-create-company-buyer.ts",import.meta.url))],bundle:true,write:false,format:"esm",platform:"node",plugins:[{name:"mutation-boundary",setup(builder){
  builder.onResolve({filter:/^@tanstack\/react-query$/},()=>({path:"query",namespace:"boundary"}));
  builder.onLoad({filter:/.*/,namespace:"boundary"},()=>({loader:"js",contents:'export const useMutation=options=>{globalThis.__companyBuyerRouteMutation=options.mutationFn;return {};};export const useQueryClient=()=>({invalidateQueries:async()=>{}});'}));
  builder.onResolve({filter:/^(react|react-router-dom)$/},args=>({path:pathToFileURL(require.resolve(args.path)).href,external:true}));
}}]});
const loaded=await import(`data:text/javascript;base64,${Buffer.from(built.outputFiles[0].text).toString("base64")}`);stop();
test("trusted Company route parameter wins over forged Company query parameters",async()=>{
  const calls:string[]=[];
  const client={fetch:async<T>(url:string)=>{calls.push(url);return {buyer:{customer_id:"actual_customer"}} as T;}};
  function Probe(){loaded.useCreateCompanyBuyer(client);return null;}
  renderToStaticMarkup(React.createElement(MemoryRouter,{initialEntries:["/b2b/companies/trusted%2Fcompany/buyers/create?company_id=foreign&id=foreign"]},React.createElement(Routes,null,React.createElement(Route,{path:"/b2b/companies/:id/buyers/create",element:React.createElement(Probe)}))));
  assert.ok(globalThis.__companyBuyerRouteMutation);await globalThis.__companyBuyerRouteMutation({email:"buyer@example.test"});
  assert.deepEqual(calls,["/admin/b2b/companies/trusted%2Fcompany/buyers/create"]);
});
