import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import test from "node:test";
import { build, stop } from "esbuild";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createMemoryRouter, Outlet, RouterProvider } from "react-router-dom";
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
  const client={fetch:async<T>(url:string)=>{calls.push(url);return {mode:"granted",buyer:{id:"buyer",customer_id:"actual_customer"},customer:{id:"actual_customer",has_account:true},delivery:{status:"pending"}} as T;}};
  let companyName: string | undefined;
  Reflect.set(globalThis,"__companyBuyerRouteMutation",undefined);
  function Probe(){const result=loaded.useCreateCompanyBuyer(client);companyName=result.companyName;return React.createElement("span",null,result.companyName);}
  // The real Admin is a DataRouter: the parent Company loader has already
  // authorized and loaded this Company before its create-Buyer outlet mounts.
  const companyData={company:{id:"trusted/company",name:"Atelier Rivage"}};
  const router=createMemoryRouter([{
    id:"company",path:"/b2b/companies/:id",loader:()=>companyData,element:React.createElement(Outlet),
    children:[{id:"buyer-create",path:"buyers/create",element:React.createElement(Probe)}],
  }],{
    initialEntries:["/b2b/companies/trusted%2Fcompany/buyers/create?company_id=foreign&id=foreign&company_name=Forged%20Company"],
    hydrationData:{loaderData:{company:companyData}},
  });
  try {
    const html=renderToStaticMarkup(React.createElement(RouterProvider,{router}));
    assert.equal(companyName,"Atelier Rivage");
    assert.ok(html.includes("Atelier Rivage"));
    assert.ok(!html.includes("Forged Company"));
    assert.deepEqual(calls,[],"Company context reuses its authorized loader without another HTTP read");
    assert.ok(globalThis.__companyBuyerRouteMutation);
    await globalThis.__companyBuyerRouteMutation({email:"buyer@example.test"});
    assert.deepEqual(calls,["/admin/b2b/companies/trusted%2Fcompany/buyers/create"]);
  } finally { router.dispose(); }
});
