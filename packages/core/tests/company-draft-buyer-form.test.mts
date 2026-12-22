import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { build, stop } from "esbuild";

type Fixture = {
  company: string; placeholder: boolean; allowed: string[];
  buyers: { value: string; label: string; email: string }[];
  values: Record<string, string>; reset: string[];
  callbacks: Record<string, { onChange(value?: string): void }>;
  requirements: string[][];
};
declare global { var __draftBuyerForm: Fixture; }
const require = createRequire(import.meta.url);
const source = fileURLToPath(new URL("../src/admin/commerce/company-draft-create-form.tsx.source", import.meta.url));
const built = await build({ entryPoints: [source], bundle: true, write: false, format: "esm", platform: "node", jsx: "automatic", plugins: [{ name: "native-form-boundaries", setup(builder) {
  builder.onLoad({ filter: /company-draft-create-form\.tsx\.source$/ }, async () => ({ contents: await readFile(source, "utf8"), loader: "tsx" }));
  builder.onResolve({ filter: /^(react(?:\/jsx-runtime)?|zod)$/ }, args => ({ path: pathToFileURL(require.resolve(args.path)).href, external: true }));
  builder.onResolve({ filter: /company-draft$/ }, () => ({ path: fileURLToPath(new URL("../src/admin/commerce/company-draft.ts", import.meta.url)) }));
  builder.onResolve({ filter: /^@medusajs\/dashboard\/hooks$|^@medusajs\/ui$|^@tanstack\/react-query$|^react-hook-form$|^react-i18next$|^react-router-dom$|^@hookform\/resolvers\/zod$|^\.\.\// }, args => ({ path: args.path, namespace: "boundary" }));
  builder.onLoad({ filter: /.*/, namespace: "boundary" }, ({ path }) => {
    const common = `import React from 'react';const f=()=>globalThis.__draftBuyerForm;const Box=({children})=>React.createElement('div',null,children);`;
    const contents = path === "@medusajs/dashboard/hooks" ? `export const usePermissions=()=>({hasAllPermissions:keys=>{globalThis.__draftBuyerForm.requirements.push(keys);return keys.every(key=>globalThis.__draftBuyerForm.allowed.includes(key))}});`
      : path === "react-hook-form" ? `export const useWatch=()=>globalThis.__draftBuyerForm.company;export const useForm=()=>({control:{},handleSubmit:fn=>fn,getValues:key=>globalThis.__draftBuyerForm.values[key],setValue:(key,value)=>{globalThis.__draftBuyerForm.values[key]=value},resetField:key=>{globalThis.__draftBuyerForm.values[key]='';globalThis.__draftBuyerForm.reset.push(key)}});`
      : path === "@hookform/resolvers/zod" ? `export const zodResolver=schema=>schema;`
      : path === "react-i18next" ? `export const useTranslation=()=>({t:key=>key});`
      : path === "react-router-dom" ? common + `export const useSearchParams=()=>[new URLSearchParams()]; export const Link=({to,children,...rest})=>React.createElement('a',{href:to,...rest},children);`
      : path === "@tanstack/react-query" ? `export const useMutation=()=>({mutateAsync:async()=>{},isPending:false});export const useQueryClient=()=>({invalidateQueries:async()=>{}});export const useQuery=()=>({data:{company:{id:globalThis.__draftBuyerForm.company,currency_code:'eur'}},isError:false});`
      : path === "@medusajs/ui" ? common + `export const Button=({children,type})=>React.createElement('button',{type},children);export const Heading=Box;export const Divider=()=>null;export const Input=({value,onChange,...props})=>React.createElement('input',{...props,value,readOnly:true});export const toast={error(){}};`
      : path.endsWith("/form") ? common + `export const Form={Field:({name,render})=>render({field:{name,value:f().values[name]??'',onChange:value=>{f().values[name]=value}}}),Item:Box,Control:Box,Label:({children,optional})=>React.createElement('label',null,children,optional?' OPTIONAL':''),Hint:Box,ErrorMessage:()=>null};`
      : path.endsWith("/combobox") ? common + `export const Combobox=props=>{f().callbacks[props.name]=props;return React.createElement('input',{name:props.name,value:props.value,readOnly:true,disabled:props.disabled});};`
      : path.endsWith("/modals") ? common + `export const RouteFocusModal=Object.assign(Box,{Form:Box,Header:Box,Body:Box,Title:Box,Description:Box,Footer:Box,Close:Box});export const useRouteModal=()=>({handleSuccess(){}});`
      : path.endsWith("/keybound-form") ? common + `export const KeyboundForm=({children})=>React.createElement('form',null,children);`
      : path.endsWith("/use-combobox-data") ? `export const useComboboxData=options=>({options:options.queryKey[0]==='b2b-company-buyers'?globalThis.__draftBuyerForm.buyers:[],isPlaceholderData:options.queryKey[0]==='b2b-company-buyers'&&globalThis.__draftBuyerForm.placeholder,isPending:false,isFetching:false,isError:false,fetchNextPage(){},isFetchingNextPage:false,searchValue:'',onSearchValueChange(){}});`
      : path.endsWith("/client") ? `export const sdk={client:{fetch:async()=>{throw Error('SSR must not send requests')}},admin:{}};`
      : path.endsWith("/commerce-space-provider") ? `export const useCommerceSpace=()=>({space:'b2b',scope:keys=>keys});export const useSpacePath=()=>path=>'/b2b'+path;`
      : (() => { throw Error(`Unspecified boundary ${path}`); })();
    return { contents, loader: "js" };
  });
} }] });
const loaded = await import(`data:text/javascript;base64,${Buffer.from(built.outputFiles[0].text).toString("base64")}`);
stop();
function fixture() {
  globalThis.__draftBuyerForm = { company: "company/A", placeholder: false, allowed: ["b2b_company:read", "b2b_company:update", "customer:read"], buyers: [{ value: "buyer", label: "Guest Buyer", email: "guest@example.test" }], values: { company_id: "company/A", customer_id: "buyer", email: "old@example.test", shipping_address_id: "old-address", region_id: "old-region" }, reset: [], callbacks: {}, requirements: [] };
  return globalThis.__draftBuyerForm;
}
const render = () => renderToStaticMarkup(React.createElement(loaded.CompanyDraftCreateForm));
test("real Company draft form requires Buyer even when a valid contact email is entered", () => {
  const schema = loaded.companyDraftFormSchema("Buyer required");
  const values = { company_id: "company", customer_id: "", email: "contact@example.test", shipping_address_id: "address", region_id: "region", sales_channel_id: "channel" };
  assert.equal(schema.safeParse(values).success, false);
  assert.equal(schema.safeParse({ ...values, customer_id: "buyer" }).success, true);
  fixture(); const html = render(); assert.ok(!html.includes("OPTIONAL"));
});
test("native field callbacks clear Company-scoped Buyer/contact and hydrate each Buyer selection", () => {
  const f = fixture(); render();
  f.callbacks.customer_id.onChange("buyer"); assert.equal(f.values.email, "guest@example.test");
  f.values.email = "manually-edited@example.test";
  f.callbacks.customer_id.onChange(undefined); assert.equal(f.values.email, ""); assert.equal(f.values.customer_id, "");
  f.values.email = "stale@example.test";
  f.callbacks.company_id.onChange("company/B");
  assert.deepEqual(f.reset, ["customer_id", "email", "shipping_address_id", "region_id"]);
  assert.equal(f.values.customer_id, ""); assert.equal(f.values.email, "");
  const pending = fixture(); pending.placeholder = true; render();
  pending.callbacks.customer_id.onChange("buyer"); assert.equal(pending.values.email, "", "old Company's retained pages cannot supply contact identity");
});
test("no Buyer guidance links to Company only with all existing membership-management permissions", () => {
  const f = fixture(); f.buyers = [];
  const html = render(); assert.ok(html.includes("b2b.drafts.create.noBuyers"));
  assert.ok(html.includes('href="/b2b/companies/company%2FA"'));
  assert.deepEqual(f.requirements, [["b2b_company:read", "b2b_company:update", "customer:read"]]);
  for (const denied of ["b2b_company:read", "b2b_company:update", "customer:read"]) {
    f.allowed = ["b2b_company:read", "b2b_company:update", "customer:read"].filter(key => key !== denied);
    assert.ok(!render().includes('href="/b2b/companies/'));
  }
  f.placeholder = true; assert.ok(!render().includes("b2b.drafts.create.noBuyers"));
});
