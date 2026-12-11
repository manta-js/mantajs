// Render the adapted native form; only modal shell/mutation and keybound submit are boundaries.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { build, stop } from "esbuild";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { adaptCoreCompanyBuyerCreate } from "../build/generation/adapt-core-company-buyer-create.mts";
const require=createRequire(import.meta.url);
const { TooltipProvider }=require("@medusajs/ui");
const react=pathToFileURL(require.resolve("react")).href;
const rhf=pathToFileURL(require.resolve("react-hook-form")).href;
declare global { var __companyBuyerForm: { values: Record<string,string>; submit?: ()=>Promise<void>; requests: unknown[]; destinations: string[] }; }
const source=fileURLToPath(new URL("../../dashboard/src/routes/customers/customer-create/components/create-customer-form/create-customer-form.tsx",import.meta.url));
const core=fileURLToPath(new URL("../src/admin/commerce",import.meta.url));
const result=await build({entryPoints:[source],bundle:true,write:false,format:"esm",platform:"node",jsx:"automatic",plugins:[{name:"native-form-boundaries",setup(builder){
  builder.onLoad({filter:/create-customer-form\.tsx$/},async args=>({contents:adaptCoreCompanyBuyerCreate(args.path,await readFile(args.path,"utf8"),core),loader:"tsx",resolveDir:path.dirname(args.path)}));
  builder.onResolve({filter:/use-create-company-buyer\.ts$/},()=>({path:"mutation",namespace:"boundary"}));
  builder.onResolve({filter:/components\/modals$/},()=>({path:"modal",namespace:"boundary"}));
  builder.onResolve({filter:/keybound-form$/},()=>({path:"submit",namespace:"boundary"}));
  builder.onResolve({filter:/lib\/client$/},()=>({path:"client",namespace:"boundary"}));
  builder.onResolve({filter:/^react-hook-form$/},()=>({path:"rhf",namespace:"boundary"}));
  builder.onResolve({filter:/^react-i18next$/},()=>({path:"i18n",namespace:"boundary"}));
  builder.onResolve({filter:/^[^./]/},args=>({path:args.path.startsWith("node:")?args.path:args.path==="radix-ui"?import.meta.resolve(args.path):pathToFileURL(require.resolve(args.path)).href,external:true}));
  builder.onLoad({filter:/.*/,namespace:"boundary"},args=>({loader:"js",contents:
    args.path==="mutation" ? 'export const useCreateCompanyBuyer=()=>({isPending:false,mutateAsync:async(body,callbacks)=>{globalThis.__companyBuyerForm.requests.push(body);callbacks.onSuccess({customer:{id:"actual_customer",email:body.email}});}});'
    :args.path==="client" ? 'export const sdk={client:{}};'
    :args.path==="i18n" ? 'export const useTranslation=()=>({t:key=>key});'
    :args.path==="rhf" ? `export * from ${JSON.stringify(rhf)};import {useForm as realUseForm} from ${JSON.stringify(rhf)};export const useForm=options=>realUseForm({...options,defaultValues:globalThis.__companyBuyerForm.values});`
    :args.path==="submit" ? `import React from ${JSON.stringify(react)};export const KeyboundForm=({onSubmit,children})=>{globalThis.__companyBuyerForm.submit=onSubmit;return React.createElement("form",null,children);};`
    :`import React from ${JSON.stringify(react)};import {FormProvider} from ${JSON.stringify(rhf)};const Box=({children})=>React.createElement("div",null,children);export const RouteFocusModal={Form:({form,children})=>React.createElement(FormProvider,form,children),Header:Box,Body:Box,Footer:Box,Close:Box};export const useRouteModal=()=>({handleSuccess:path=>globalThis.__companyBuyerForm.destinations.push(path)});`,
  }));
}}]});
const loaded=await import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString("base64")}`);stop();
function render(email:string) {
  globalThis.__companyBuyerForm={values:{email,first_name:"Alex",last_name:"Buyer",phone:"123"},requests:[],destinations:[]};
  return renderToStaticMarkup(React.createElement(TooltipProvider,null,React.createElement(MemoryRouter,null,React.createElement(loaded.CreateCustomerForm))));
}
test("native create form renders native controls, submits its validated fields, and opens actual Buyer detail",async()=>{
  const html=render("buyer@example.test");
  for(const name of ["first_name","last_name","email","phone"])assert.ok(html.includes(`name="${name}"`),name);
  assert.doesNotMatch(html,/name="company_name"|address_1|buyer-create/);
  assert.ok(html.includes("actions.cancel"));assert.ok(html.includes("actions.create"));
  await globalThis.__companyBuyerForm.submit?.();
  assert.deepEqual(globalThis.__companyBuyerForm.requests,[{email:"buyer@example.test",first_name:"Alex",last_name:"Buyer",phone:"123"}]);
  assert.deepEqual(globalThis.__companyBuyerForm.destinations,["/b2b/buyers/actual_customer"]);
});
test("native email validation prevents a malformed identity from reaching Company mutation",async()=>{
  render("not an email");await globalThis.__companyBuyerForm.submit?.();assert.deepEqual(globalThis.__companyBuyerForm.requests,[]);assert.deepEqual(globalThis.__companyBuyerForm.destinations,[]);
});
