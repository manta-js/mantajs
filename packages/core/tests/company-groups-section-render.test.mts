// Actual Core RemoteTable and native Orders/Customers table rendering. HTTP,
// portfolio, host locale and permission contexts are fixtures. No generated
// screens bundle or browser/backend authorization receipt is involved.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import test from "node:test";
import { build, stop } from "esbuild";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { coreTranslations } from "../src/admin/i18n/core-translations.ts";

declare global { var __companyGroups: { allow: boolean; calls: string[]; resource: Record<string, unknown>; i18n: any }; }
const require = createRequire(import.meta.url);
const { TooltipProvider } = require("@medusajs/ui");
const i18next = require("i18next");
const english = i18next.createInstance();
const nativeEnglish = JSON.parse(await readFile(new URL("../../dashboard/src/i18n/translations/en.json", import.meta.url), "utf8"));
await english.init({ lng: "en", resources: { en: { translation: { ...nativeEnglish, b2b: { ...nativeEnglish.b2b, core: coreTranslations.en } } } }, interpolation: { escapeValue: false } });
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const result = await build({
  stdin: { contents: `export * from ${JSON.stringify(path.join(root, "src/admin/components/company-groups-section.tsx"))}; export {RemoteTable} from ${JSON.stringify(path.join(root, "src/admin/components/table.tsx"))};`, loader: "tsx", resolveDir: root }, bundle: true, write: false, format: "esm", platform: "node", jsx: "automatic",
  banner: { js: `import {createRequire as createNodeRequire} from "node:module"; const require=createNodeRequire(${JSON.stringify(import.meta.url)});` },
  plugins: [{ name: "resource-boundaries", setup(builder) {
    builder.onResolve({ filter: /^file:\/\// }, args => ({ path: args.path, external: true }));
    builder.onResolve({ filter: /^@medusajs\/(?:ui|icons)$/ }, args => ({ path: args.kind === "require-call" ? require.resolve(args.path) : pathToFileURL(require.resolve(args.path)).href, external: true }));
    builder.onResolve({ filter: /^@manta\/native-(data-table|use-data-table)$/ }, args => ({ path: fileURLToPath(new URL(args.path.endsWith("use-data-table") ? "../../dashboard/src/hooks/use-data-table.tsx" : "../../dashboard/src/components/table/data-table/data-table.tsx", import.meta.url)) }));
    builder.onResolve({ filter: /commerce\/screens$/ }, () => ({ path: path.join(root, "src/admin/commerce/native-remote-table.tsx.source") }));
    builder.onLoad({ filter: /native-remote-table\.tsx\.source$/ }, async args => ({ contents: await readFile(args.path, "utf8"), loader: "tsx", resolveDir: path.dirname(args.path) }));
    builder.onResolve({ filter: /^react-i18next$/ }, () => ({ path: "locale", namespace: "boundary" }));
    builder.onResolve({ filter: /^(react(?:\/jsx-runtime)?|react-router-dom|@medusajs\/ui)$/ }, args => ({ path: pathToFileURL(require.resolve(args.path)).href, external: true }));
    builder.onResolve({ filter: /^@medusajs\/dashboard\/hooks$/ }, () => ({ path: "permissions", namespace: "boundary" }));
    builder.onResolve({ filter: /lib\/sales-portfolio$/ }, () => ({ path: "sales", namespace: "boundary" }));
    builder.onResolve({ filter: /lib\/api$/ }, () => ({ path: "resource", namespace: "boundary" }));
    builder.onLoad({ filter: /.*/, namespace: "boundary" }, args => ({ loader: "js", contents:
      args.path === "permissions" ? "export const PermissionGuard = ({permission,children}) => { if(permission!=='b2b_company_group:read')throw Error('wrong permission'); return globalThis.__companyGroups.allow ? children : null; };"
      : args.path === "locale" ? "export const getI18n=()=>globalThis.__companyGroups.i18n;export const useTranslation=()=>({t:globalThis.__companyGroups.i18n.t.bind(globalThis.__companyGroups.i18n),i18n:globalThis.__companyGroups.i18n});"
      : args.path === "sales" ? "export const accountManagerFilter=()=>[];export const hasPortfolioList=()=>false; export const useSalesPortfolio=()=>({loading:false}); export const SalesPortfolioFilter=()=>null; export const salesPortfolioColumns=()=>[];"
      : "export const date = value => String(value); export const query = value => new URLSearchParams(Object.entries(value).filter(([,v])=>v!==undefined)).toString(); export const useResource = path => {globalThis.__companyGroups.calls.push(path);return {refresh(){},...globalThis.__companyGroups.resource};};",
    }));
  } }],
});
const loaded = await import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString("base64")}`);
stop();
function render(resource: Record<string, unknown>, allow = true, entry = "/") {
  globalThis.__companyGroups = { allow, calls: [], resource, i18n: english };
  return renderToStaticMarkup(React.createElement(TooltipProvider, null, React.createElement(MemoryRouter, { initialEntries: [entry] }, React.createElement(loaded.CompanyGroupsSection, { companyId: "Company/One" }))));
}
test("Company profile groups show native table columns and linked membership results", () => {
  const html = render({ data: { company_groups: [{ id: "wholesale", name: "Wholesale", description: "Trade clients", created_at: "2026-12-11" }], count: 1 }, loading: false });
  for (const text of ["Company groups", "Name", "Description", "Created", "Wholesale", "Trade clients", "2026-12-11"]) assert.ok(html.includes(text), text);
  assert.ok(html.includes('href="/b2b/company-groups/wholesale"'));
  const url = new URL(globalThis.__companyGroups.calls[0], "http://test");
  assert.equal(url.searchParams.get("company_id"), "Company/One");
  assert.equal(url.searchParams.get("limit"), "20");
});
test("Company profile groups retain native empty, loading and retryable error states", () => {
  const empty = render({ data: { company_groups: [], count: 0 }, loading: false });
  assert.ok(empty.includes("No company groups linked"));
  assert.ok(empty.includes("Add this company to a group from the company group"));
  assert.ok(!empty.includes("New company groups will appear here"));
  const loading = render({ loading: true });
  assert.ok(loading.includes("Company groups"));
  assert.ok(loading.includes("animate-pulse"), "Native loading skeleton is rendered");
  const html = render({ loading: false, error: "Cannot load groups" });
  assert.ok(html.includes('role="alert"')); assert.ok(html.includes("Cannot load groups")); assert.ok(html.includes("Retry"));
});
test("read-denied Company groups mount neither table nor membership request", () => {
  assert.equal(render({}, false), "");
  assert.deepEqual(globalThis.__companyGroups.calls, []);
});

test("remote Company tables restore search, filtering, sorting and page from their URL", () => {
 const state = encodeURIComponent(JSON.stringify({pageIndex: 2, search: "Wholesale", filtering: {status: "active"}, sorting: {id: "name", desc: true}}));
 render({ data: {company_groups: [], count: 40}, loading: false}, true, `/?table:company_groups=${state}`);
 const url = new URL(globalThis.__companyGroups.calls[0], "http://test");
 assert.equal(url.searchParams.get("q"), "Wholesale");
 assert.equal(url.searchParams.get("offset"), "40");
 assert.equal(url.searchParams.get("status"), null, "URL cannot invent a filter that this table does not expose");
 assert.equal(url.searchParams.get("order"), "-name");
});

test("malformed remote table URL state falls back to native defaults", () => {
 for (const value of ['null', '[1]', '{invalid', '{"pageIndex":-1}', '{"pageIndex":1.5}', '{"pageIndex":"Infinity"}']) {
  assert.doesNotThrow(() => render({data:{company_groups:[],count:0}}, true, `/?table:company_groups=${encodeURIComponent(value)}`));
  const url = new URL(globalThis.__companyGroups.calls[0], "http://test");
  assert.equal(url.searchParams.get("offset"), "0");
 }
});

test("remote URL state restores declared filters and cannot override search, paging or portfolio parameters", () => {
 globalThis.__companyGroups = { allow: true, calls: [], resource: {data:{companies:[],count:0}}, i18n: english };
 const state = encodeURIComponent(JSON.stringify({pageIndex:2,search:"Wholesale",filtering:{status:"active",q:"hidden",limit:"99",offset:"99",sales_representative_id:"foreign"}}));
 renderToStaticMarkup(React.createElement(TooltipProvider, null, React.createElement(MemoryRouter, {initialEntries:[`/?table:companies=${state}`]}, React.createElement(loaded.RemoteTable, {
  path:"/admin/b2b/companies",collection:"companies",title:"Companies",columns:[],pageSize:20,filters:[{id:"status",type:"radio",label:"Status",options:[{label:"Active",value:"active"}]}],
 }))));
 const url = new URL(globalThis.__companyGroups.calls[0], "http://test");
 assert.equal(url.searchParams.get("status"),"active"); assert.equal(url.searchParams.get("q"),"Wholesale");
 assert.equal(url.searchParams.get("limit"),"20"); assert.equal(url.searchParams.get("offset"),"40");
 assert.equal(url.searchParams.get("sales_representative_id"), null);
});


test("Company groups forward the server count to the real native twenty-row pagination", () => {
  const html = render({data:{company_groups:[{id:"one",name:"Wholesale",created_at:"2026-12-11"}],count:41},loading:false});
  assert.ok(html.includes("20 of 41 results"));
});

test("Company membership ownership remains fixed when URL parameters name another Company", () => {
  render({data:{company_groups:[],count:0},loading:false},true,"/?company_id=other&company_groups_company_id=other");
  const url = new URL(globalThis.__companyGroups.calls[0],"http://test");
  assert.equal(url.searchParams.get("company_id"),"Company/One");
  assert.equal(url.searchParams.getAll("company_id").length,1);
});
