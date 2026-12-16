// Company identity now belongs inside the adapted native section, not a widget.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import test from "node:test";
import { build, stop } from "esbuild";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
declare global { var __orderIdentityPermissions: string[] | undefined; }
const require=createRequire(import.meta.url);
const { TooltipProvider }=require("@medusajs/ui");
const render=(element:React.ReactNode)=>renderToStaticMarkup(React.createElement(TooltipProvider,null,element));
const output=await build({entryPoints:[fileURLToPath(new URL("../src/admin/commerce/order-company-identity.tsx",import.meta.url))],bundle:true,write:false,format:"esm",platform:"node",jsx:"automatic",plugins:[{name:"host",setup(builder){builder.onResolve({filter:/^react-i18next$/},()=>({path:"labels",namespace:"labels"}));builder.onLoad({filter:/.*/,namespace:"labels"},()=>({loader:"js",contents:'export const useTranslation=()=>({t:key=>({"fields.name":"Name","b2b.orders.contact":"Buyer","fields.email":"Email","b2b.orders.orderEmail":"Order email"}[key]||key)});'}));builder.onResolve({filter:/^@medusajs\/dashboard\/hooks$/},()=>({path:"permissions",namespace:"boundary"}));builder.onLoad({filter:/.*/,namespace:"boundary"},()=>({loader:"js",contents:"export const usePermissions=()=>({hasPermission:p=>!globalThis.__orderIdentityPermissions||globalThis.__orderIdentityPermissions.includes(p)});export const PermissionGuard=({children,permission})=>!globalThis.__orderIdentityPermissions||globalThis.__orderIdentityPermissions.includes(permission)?children:null;"}));builder.onResolve({filter:/^(react(?:\/jsx-runtime)?|react-router-dom|@medusajs\/ui)$/},args=>({path:pathToFileURL(require.resolve(args.path)).href,external:true}));}}]});
const identity=await import(`data:text/javascript;base64,${Buffer.from(output.outputFiles[0].text).toString("base64")}`);stop();
test("native Company section keeps the real Buyer and separate transaction email",()=>{
  const html=render(React.createElement(MemoryRouter,{initialEntries:["/app/b2b/orders/one"],basename:"/app"},React.createElement(identity.OrderCompanyIdentity,{order:{company:{id:"company/A",name:"Company A"},email:"contact@example.test",customer:{id:"buyer",first_name:"Alex",last_name:"Buyer",email:"alex@example.test"},shipping_address:{first_name:"Service",last_name:"Achats"}}})));
  assert.ok(html.includes('href="/app/b2b/companies/company%2FA"'));
  assert.ok(html.indexOf("Company A")<html.indexOf("Alex Buyer"));assert.ok(html.indexOf("Alex Buyer")<html.indexOf("contact@example.test"));
  assert.ok(html.includes("alex@example.test")); assert.doesNotMatch(html,/Service Achats|B2B order|Company at purchase|Back to B2B orders|native order below/);
});
test("missing identity values render safe text without dead links",()=>{
  const html=render(React.createElement(MemoryRouter,null,React.createElement(identity.OrderCompanyIdentity,{order:{}})));
  assert.doesNotMatch(html,/href=|undefined|null/);assert.ok(html.includes("—"));
});
test("Company list cell is plain text and leaves navigation to the native Order row",()=>{
  const html=render(React.createElement(MemoryRouter,null,React.createElement(identity.OrderCompanyCell,{order:{company:{id:"company",name:"Company A"},email:"contact@example.test"}})));
  assert.ok(html.includes("Company A"));assert.doesNotMatch(html,/href=|contact@example.test/);
});
test("Company/contact values remain escaped text",()=>{
  const html=render(React.createElement(MemoryRouter,null,React.createElement(identity.OrderCompanyIdentity,{order:{company:{id:"company",name:"<script>alert(1)</script>"},email:"contact@example.test",shipping_address:{first_name:"<img src=x>"}}})));
  assert.doesNotMatch(html,/<script>|<img src=x>/);assert.ok(html.includes("&lt;script&gt;"));
});
test("restricted roles see order Company identity without native Customer contact access",()=>{
  globalThis.__orderIdentityPermissions=["order:read","b2b_company:read"];
  try {
    const html=render(React.createElement(MemoryRouter,null,React.createElement(identity.OrderCompanyIdentity,{order:{company:{id:"company",name:"Company A"},email:"private@example.test",customer:{first_name:"Private",email:"private@example.test"}}})));
    assert.ok(html.includes('href="/b2b/companies/company"'));assert.ok(html.includes("Company A"));
    assert.doesNotMatch(html,/Private|private@example.test|>Contact</);
    globalThis.__orderIdentityPermissions=["order:read"];
    const snapshot=render(React.createElement(MemoryRouter,null,React.createElement(identity.OrderCompanyIdentity,{order:{company:{id:"company",name:"Company A"}}})));
    assert.ok(snapshot.includes("Company A"));assert.doesNotMatch(snapshot,/href=/);
  } finally { globalThis.__orderIdentityPermissions=undefined; }
});
