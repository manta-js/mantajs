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
import { buyerTranslations } from "../src/admin/i18n/buyer-translations.ts";
import { adaptCoreBuyers } from "../build/generation/adapt-core-buyers.mts";
const require = createRequire(import.meta.url);
const source = fileURLToPath(new URL("../../dashboard/src/routes/customers/customer-detail/components/customer-general-section/customer-general-section.tsx", import.meta.url));
const core = fileURLToPath(new URL("../src/admin/commerce", import.meta.url));
const react = pathToFileURL(require.resolve("react")).href;
const result = await build({ stdin: { contents: `import {useCustomerTableColumns} from ${JSON.stringify(fileURLToPath(new URL("../../dashboard/src/hooks/table/columns/use-customer-table-columns.tsx",import.meta.url)))};export function BuyerColumns({customer}) {const columns=useCustomerTableColumns();return <table><thead><tr>{columns.map((column,i)=><th key={i}>{column.header?.({})}</th>)}</tr></thead><tbody><tr>{columns.map((column,i)=><td key={i}>{column.cell?.({getValue:()=>customer[column.accessorKey],row:{original:customer}})}</td>)}</tr></tbody></table>;} export {CustomerGeneralSection} from ${JSON.stringify(source)};export * from ${JSON.stringify(path.join(core,"../components/company-buyer-access.tsx"))};`, resolveDir:core, loader:"tsx" }, bundle: true, write: false, format: "esm", platform: "node", jsx: "automatic", plugins: [{ name: "Buyer-general", setup(builder) {
  builder.onLoad({ filter: /(?:customer-general-section|use-customer-table-columns)\.tsx$/ }, async args => ({ contents: adaptCoreBuyers(args.path, await readFile(args.path, "utf8"), core), loader: "tsx", resolveDir: path.dirname(args.path) }));
  builder.onResolve({ filter: /buyer-personal-account(?:\.ts)?$/ }, () => ({ path: "personal", namespace: "boundary" }));
  builder.onResolve({ filter: /buyer-invite\.tsx$/ }, () => ({ path: "invite", namespace: "boundary" }));
  builder.onResolve({ filter: /(?:common\/action-menu|hooks\/api\/customers|hooks\/use-resource-permissions|providers\/commerce-space-provider)$/ }, () => ({ path: "native-context", namespace: "boundary" }));
  builder.onResolve({ filter: /^react-i18next$/ }, () => ({ path: "i18n", namespace: "boundary" }));
  builder.onResolve({ filter: /^[^./]/ }, args => ({ path: args.path.startsWith("node:") ? args.path : pathToFileURL(require.resolve(args.path)).href, external: true }));
  builder.onLoad({ filter: /.*/, namespace: "boundary" }, args => ({ loader: "js", contents:
    args.path === "personal" ? `export const useBuyerPersonalAccount=()=>globalThis.__buyerMixed;`
    : args.path === "i18n" ? `const labels={...${JSON.stringify(buyerTranslations.en)},active:"Active"};export const useTranslation=()=>({t:key=>labels[key.replace(/^b2b\\.buyers\\./,"")]||({"customers.fields.guest":"Guest","customers.fields.registered":"Registered"}[key])||key});export const getI18n=()=>undefined;`
    : args.path === "invite" ? `import React from ${JSON.stringify(react)};export const BuyerInviteAction=()=>React.createElement("button",null,"Invite");`
    : 'export const ActionMenu=()=>null;export const useDeleteCustomer=()=>({mutateAsync:async()=>{}});export const useCustomerPermissions=()=>({canUpdate:false,canDelete:false});export const useCommerceSpace=()=>({space:"b2b"});export const useSpacePath=()=>path=>path;' }));
} }] });
const loaded = await import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString("base64")}`); stop();
const render = (customer: Record<string, unknown>) => renderToStaticMarkup(React.createElement(MemoryRouter, null, React.createElement(loaded.CustomerGeneralSection, { customer })));
declare global { var __buyerMixed: boolean; }
test("Buyer identity keeps name, email and phone; Personal account is visible only in mixed mode",()=>{
 for(const mixed of [true,false]){
  globalThis.__buyerMixed=mixed;
  const html=render({id:"gabriel",first_name:"Gabriel",last_name:"Martin",email:"gabriel@example.test",phone:"+33 123",has_account:false});
  assert.match(html,/<h1[^>]*>Gabriel Martin<\/h1>/);assert.equal(html.split("Gabriel Martin").length-1,1);
  assert.ok(html.includes("gabriel@example.test"));assert.ok(html.includes("+33 123"));
  assert.equal(html.includes("Personal account"),mixed);assert.equal(html.includes("Guest"),mixed);
  assert.doesNotMatch(html,/Account created|Not invited/);
 }
});
test("Company invitation and access remain separate from any personal account",()=>{
 const pending=renderToStaticMarkup(React.createElement(loaded.CompanyInvitationStatus,{status:"pending",customer:{has_account:true}}));
 assert.ok(pending.includes("Pending"));assert.doesNotMatch(pending,/Registered|Account created|Accepted/);
 for(const [active,hasMembership,label] of [[true,true,"Active"],[false,true,"Revoked"],[false,false,"Not granted"]] as const){
  const html=renderToStaticMarkup(React.createElement(loaded.CompanyBuyerAccess,{active,hasMembership}));assert.ok(html.includes(label));
 }
});

test("real native Buyer columns show Personal account in mixed mode and omit it in B2B only",()=>{
 for(const mixed of [true,false]){
  globalThis.__buyerMixed=mixed;
  const html=renderToStaticMarkup(React.createElement(loaded.BuyerColumns,{customer:{email:"native@example.test",first_name:"Gabriel",last_name:"Martin",has_account:true}}));
  assert.ok(html.includes("native@example.test"));assert.ok(html.includes("Gabriel Martin"));assert.equal(html.includes("Personal account"),mixed);assert.equal(html.includes("Registered"),mixed);assert.doesNotMatch(html,/Not invited|Account created|Invitation accepted/);
 }
});
