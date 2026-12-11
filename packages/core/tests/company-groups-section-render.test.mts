// Actual native RemoteTable rendering; resource and permission contexts are
// fixture boundaries. This does not claim an integrated merchant browser run.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import test from "node:test";
import { build, stop } from "esbuild";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";

declare global { var __companyGroups: { allow: boolean; calls: string[]; resource: Record<string, unknown> }; }
const require = createRequire(import.meta.url);
const { TooltipProvider } = require("@medusajs/ui");
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const result = await build({
  stdin: { contents: `export * from ${JSON.stringify(path.join(root, "src/admin/components/company-groups-section.tsx"))}; export {RemoteTable} from ${JSON.stringify(path.join(root, "src/admin/components/table.tsx"))};`, loader: "tsx", resolveDir: root }, bundle: true, write: false, format: "esm", platform: "node", jsx: "automatic",
  plugins: [{ name: "resource-boundaries", setup(builder) {
    builder.onResolve({ filter: /^(react(?:\/jsx-runtime)?|react-router-dom|@medusajs\/ui)$/ }, args => ({ path: pathToFileURL(require.resolve(args.path)).href, external: true }));
    builder.onResolve({ filter: /^@medusajs\/dashboard\/hooks$/ }, () => ({ path: "permissions", namespace: "boundary" }));
    builder.onResolve({ filter: /lib\/sales-portfolio$/ }, () => ({ path: "sales", namespace: "boundary" }));
    builder.onResolve({ filter: /lib\/api$/ }, () => ({ path: "resource", namespace: "boundary" }));
    builder.onLoad({ filter: /.*/, namespace: "boundary" }, args => ({ loader: "js", contents:
      args.path === "permissions" ? "export const PermissionGuard = ({permission,children}) => { if(permission!=='b2b_company_group:read')throw Error('wrong permission'); return globalThis.__companyGroups.allow ? children : null; };"
      : args.path === "sales" ? "export const hasPortfolioList=()=>false; export const useSalesPortfolio=()=>({loading:false}); export const SalesPortfolioFilter=()=>null; export const salesPortfolioColumns=()=>[];"
      : "export const date = value => String(value); export const query = value => new URLSearchParams(Object.entries(value).filter(([,v])=>v!==undefined)).toString(); export const useResource = path => {globalThis.__companyGroups.calls.push(path);return {refresh(){},...globalThis.__companyGroups.resource};};",
    }));
  } }],
});
const loaded = await import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString("base64")}`);
stop();
function render(resource: Record<string, unknown>, allow = true, entry = "/") {
  globalThis.__companyGroups = { allow, calls: [], resource };
  return renderToStaticMarkup(React.createElement(TooltipProvider, null, React.createElement(MemoryRouter, { initialEntries: [entry] }, React.createElement(loaded.CompanyGroupsSection, { companyId: "Company/One" }))));
}
test("Company profile groups show native table columns and linked membership results", () => {
  const html = render({ data: { company_groups: [{ id: "wholesale", name: "Wholesale", description: "Trade clients", created_at: "2026-12-11" }], count: 1 }, loading: false });
  for (const text of ["Company groups", "Name", "Description", "Created", "Wholesale", "Trade clients", "2026-12-11"]) assert.ok(html.includes(text), text);
  assert.ok(html.includes('href="/b2b/company-groups/wholesale"'));
  const url = new URL(globalThis.__companyGroups.calls[0], "http://test");
  assert.equal(url.searchParams.get("company_id"), "Company/One");
  assert.equal(url.searchParams.get("limit"), "10");
});
test("Company profile groups retain native empty, loading and retryable error states", () => {
  const empty = render({ data: { company_groups: [], count: 0 }, loading: false });
  assert.ok(empty.includes("No company groups linked"));
  assert.ok(empty.includes("Add this company to a group from the company group"));
  assert.ok(!empty.includes("New company groups will appear here"));
  assert.ok(render({ loading: true }).includes("Company groups"));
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
 assert.equal(url.searchParams.get("offset"), "20");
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
 globalThis.__companyGroups = { allow: true, calls: [], resource: {data:{companies:[],count:0}} };
 const state = encodeURIComponent(JSON.stringify({pageIndex:2,search:"Wholesale",filtering:{status:"active",q:"hidden",limit:"99",offset:"99",sales_representative_id:"foreign"}}));
 renderToStaticMarkup(React.createElement(TooltipProvider, null, React.createElement(MemoryRouter, {initialEntries:[`/?table:companies=${state}`]}, React.createElement(loaded.RemoteTable, {
  path:"/admin/b2b/companies",collection:"companies",title:"Companies",columns:[],pageSize:10,filters:[{id:"status",type:"radio",label:"Status",options:[{label:"Active",value:"active"}]}],
 }))));
 const url = new URL(globalThis.__companyGroups.calls[0], "http://test");
 assert.equal(url.searchParams.get("status"),"active"); assert.equal(url.searchParams.get("q"),"Wholesale");
 assert.equal(url.searchParams.get("limit"),"10"); assert.equal(url.searchParams.get("offset"),"20");
 assert.equal(url.searchParams.get("sales_representative_id"), null);
});
