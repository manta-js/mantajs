// Company identity now belongs inside the adapted native section, not a widget.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import test from "node:test";
import { build, stop } from "esbuild";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
const require=createRequire(import.meta.url);
const { TooltipProvider }=require("@medusajs/ui");
const render=(element:React.ReactNode)=>renderToStaticMarkup(React.createElement(TooltipProvider,null,element));
const output=await build({entryPoints:[fileURLToPath(new URL("../src/admin/commerce/order-company-identity.tsx",import.meta.url))],bundle:true,write:false,format:"esm",platform:"node",jsx:"automatic",plugins:[{name:"host",setup(builder){builder.onResolve({filter:/^(react(?:\/jsx-runtime)?|react-router-dom|@medusajs\/ui)$/},args=>({path:pathToFileURL(require.resolve(args.path)).href,external:true}));}}]});
const identity=await import(`data:text/javascript;base64,${Buffer.from(output.outputFiles[0].text).toString("base64")}`);stop();
test("native Company section renders Company link then named contact and current transaction email",()=>{
  const html=render(React.createElement(MemoryRouter,{initialEntries:["/app/b2b/orders/one"],basename:"/app"},React.createElement(identity.OrderCompanyIdentity,{order:{company:{id:"company/A",name:"Company A"},email:"contact@example.test",shipping_address:{first_name:"Alex",last_name:"Contact"}}})));
  assert.ok(html.includes('href="/app/b2b/companies/company%2FA"'));
  assert.ok(html.indexOf("Company A")<html.indexOf("Alex Contact"));assert.ok(html.indexOf("Alex Contact")<html.indexOf("contact@example.test"));
  assert.doesNotMatch(html,/B2B order|Company at purchase|Back to B2B orders|native order below/);
});
test("missing identity values render safe text without dead links",()=>{
  const html=render(React.createElement(MemoryRouter,null,React.createElement(identity.OrderCompanyIdentity,{order:{}})));
  assert.doesNotMatch(html,/href=|undefined|null/);assert.ok(html.includes("Company"));
});
test("Company list cells retain the native row link without nesting another anchor",()=>{
  const html=render(React.createElement(MemoryRouter,null,React.createElement(identity.OrderCompanyCell,{order:{company:{id:"company",name:"Company A"},email:"contact@example.test"}})));
  assert.ok(html.includes("Company A"));assert.doesNotMatch(html,/<a\b/);
});
test("Company/contact values remain escaped text",()=>{
  const html=render(React.createElement(MemoryRouter,null,React.createElement(identity.OrderCompanyIdentity,{order:{company:{id:"company",name:"<script>alert(1)</script>"},email:"contact@example.test",shipping_address:{first_name:"<img src=x>"}}})));
  assert.doesNotMatch(html,/<script>|<img src=x>/);assert.ok(html.includes("&lt;script&gt;"));
});
