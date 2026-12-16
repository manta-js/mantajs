import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { test } from "node:test";
import vm from "node:vm";
import ts from "typescript";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import * as actualApi from "../src/admin/shared/lib/api";

// Real Medusa DataTable SSR, with server data and current permissions supplied
// at their public boundaries. This does not substitute for the browser recipe.
function render(row: Record<string, any>, permissions = ["b2b_company:read", "customer:read", "user:read", "order:create"], query = "", buyerQuery?: Record<string, any>) {
  const calls: string[] = [];
  const directory = new URL("../src/admin/shared/components/", import.meta.url);
  function load(name: string) {
    const file = new URL(name + ".tsx", directory);
    const nativeRequire = createRequire(file);
    const exports: any = {};
    const context = vm.createContext({ exports, console, Date, URLSearchParams, require(id: string) {
      if (id === "react-i18next") return { useTranslation: () => ({ t: (_key: string, value: any) => typeof value === "string" ? value : String(value.defaultValue).replaceAll("{{title}}", value.title) }) };
      if (id === "@medusajs/dashboard/hooks") return { usePermissions: () => ({ hasPermission: (permission: string) => permissions.includes(permission) }), useDate: () => ({ getFullDate: ({date}: {date: string}) => new Date(date).toLocaleDateString("en-US", {year:"numeric",month:"short",day:"numeric"}) }) };
      if (id === "@mantajs/core/admin-sales") return { hasPortfolioList: () => false, useSalesPortfolio: () => ({ loading: false }), SalesPortfolioFilter: () => null, salesPortfolioColumns: () => [] };
      if (id === "@mantajs/core/admin-filter-menu") {
        const source = new URL("../../../../../core/src/admin/lib/table-filter-menu.tsx", file);
        const actualExports: Record<string, unknown> = {};
        vm.runInNewContext(ts.transpileModule(readFileSync(source, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }).outputText, { exports: actualExports, require: createRequire(source) });
        return actualExports;
      }
      if (id === "../lib/api") return { ...actualApi, useResource: (path: string | null) => {
        if (path) calls.push(path);
        return { data: path?.includes("/admin/users/") ? { user: { first_name: "Robin", last_name: "Marchand" } } : { sales_proposals: [row], count: 100 }, loading: false, refresh() {} };
      } };
      if (id === "./table") return load("table");
      if (id === "./negotiation-buyers") return load("negotiation-buyers");
      if (id === "@tanstack/react-query") {
        const native = nativeRequire(id);
        return { ...native, useQuery: (options: any) => options.queryKey[1] === "negotiation-buyer-actor"
          ? { data: {user:{id:"native_admin"}}, isError:false, isFetching:false }
          : buyerQuery || native.useQuery(options) };
      }
      return nativeRequire(id);
    } });
    vm.runInContext(ts.transpileModule(readFileSync(file, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }).outputText, context);
    return exports;
  }
  const { TooltipProvider } = createRequire(import.meta.url)("@medusajs/ui");
  const component = createElement(load("negotiation-list").NegotiationList, { kind: "sales-proposals" });
  const { QueryClient, QueryClientProvider } = createRequire(import.meta.url)("@tanstack/react-query");
  const queryClient = new QueryClient({defaultOptions:{queries:{retry:false}}});
  const html = renderToStaticMarkup(createElement(QueryClientProvider, {client:queryClient}, createElement(MemoryRouter, { initialEntries: ["/b2b/sales-proposals" + query] }, createElement(TooltipProvider, { children: component }))));
  queryClient.clear();
  return { html, visible: html.replace(/<[^>]*>/g, ""), calls };
}
const fixture = { id: "private_proposition", company_id: "company_1", company: { name: "Atelier Rivage" }, display_id: 42, status: "published", revision: 1, assignee_user_id: "user_1", draft_order: { customer_id: "cus_actual", customer: {id:"cus_actual",first_name:"Alex",last_name:"Martin",email:"alex@example.test"}, email: "delivery@example.test", shipping_address: { first_name: "Service", last_name: "Achats" }, currency_code: "eur", total: 10 } };
test("negotiation tables show native numbering, neutral company text and named contact with secondary email", () => {
  const { html, visible } = render(fixture);
  assert.match(visible, /#42/);
  assert.doesNotMatch(html, /href="\/b2b\/companies\//);
  assert.match(html, /title="Alex Martin"/);
  assert.match(html, /title="alex@example.test"/);
  assert.ok(!visible.includes("private_proposition"));
  assert.ok(!visible.includes("company_1"));
  assert.ok(!visible.includes("Create proposal"));
  assert.doesNotMatch(html, /href="\/b2b\/draft-orders\/create"/);
});
test("restricted roles retain row navigation but receive no company link or create action", () => {
  const { html, visible, calls } = render(fixture, []);
  assert.ok(visible.includes("Atelier Rivage"));
  assert.doesNotMatch(html, /href="\/b2b\/companies\//);
  assert.match(html, /cursor-pointer/);
  assert.ok(!visible.includes("Create proposal"));
  assert.ok(!visible.includes("alex@example.test"));
  assert.ok(!visible.includes("Alex Martin"));
  assert.ok(!calls.some(path => path.startsWith("/admin/users/")));
});
test("email-only and missing negotiation identities never expose identifiers as names", () => {
  const { visible } = render({ ...fixture, company: undefined, display_id: undefined, draft_order: undefined, contact: "email-only@example.test" });
  assert.ok(!visible.includes("email-only@example.test"));
  assert.ok(!visible.includes("private_proposition"));
  assert.ok(!visible.includes("company_1"));
});
test("negotiation table applies restored URL query state to the server read", () => {
  const query = "?" + new URLSearchParams({ "table:sales_proposals": JSON.stringify({ pageIndex: 2, search: "Rivage", sorting: { id: "created_at", desc: true }, filtering: { status: ["published"] } }) }).toString();
  const { calls } = render(fixture, [], query);
  const url = new URL(calls.find(path => path.startsWith("/admin/b2b/sales-proposals"))!, "http://test.invalid");
  assert.equal(url.searchParams.get("offset"), "40");
  assert.equal(url.searchParams.get("limit"), "20");
  assert.equal(url.searchParams.get("q"), "Rivage");
  assert.equal(url.searchParams.get("status"), "published");
  assert.equal(url.searchParams.get("order"), "-created_at");
});

test("commercial table exposes the native Add filter control before its grouped search tools", () => {
  const { html, visible } = render(fixture);
  assert.match(visible, /Add filter/);
  assert.match(html, /role="group" aria-label="Table filters"/);
  assert.match(html, /role="group" aria-label="Table controls"/);
  assert.ok(html.indexOf('aria-label="Table filters"') < html.indexOf('aria-label="Table controls"'));
  assert.match(html, /placeholder="Search Sales proposals"/);
});

test("a pending native filter is displayed without sending an empty status to the server", () => {
  const query = "?" + new URLSearchParams({ "table:sales_proposals": JSON.stringify({ filtering: { status: null } }) }).toString();
  const { calls } = render(fixture, [], query);
  const url = new URL(calls.find(path => path.startsWith("/admin/b2b/sales-proposals"))!, "http://test.invalid");
  assert.equal(url.searchParams.has("status"), false);
});

test("commercial default columns fit the native list while optional follow-up columns stay available", () => {
  const { html } = render({...fixture, created_at:"2026-12-15T12:34:56Z"});
  const headers = [...html.matchAll(/<th\b[^>]*>([\s\S]*?)<\/th>/g)].map(match=>match[1].replace(/<[^>]*>/g,""));
  for(const name of ["Reference","Company","Status","Buyer","Total","Created"]) assert.ok(headers.includes(name), name);
  for(const name of ["Revision","Follow up owner","Next action","Due"]) assert.ok(!headers.includes(name), name);
  const query="?"+new URLSearchParams({"table:sales_proposals":JSON.stringify({columns:{revision:true,follow_up_action:true}})});
  const selected=render(fixture,undefined,query).html;
  assert.match(selected, />Revision</);assert.match(selected, />Next action</);
});

test("a denied Buyer read hides previously cached identity without using transaction or delivery fallbacks", () => {
  const { visible } = render(fixture, undefined, "", {data:[{id:"cus_actual",first_name:"Cached",email:"cached@example.test"}],isError:true,isFetching:false});
  assert.ok(!visible.includes("Cached"));
  assert.ok(!visible.includes("Alex Martin"));
  assert.ok(!visible.includes("Service Achats"));
  assert.ok(!visible.includes("delivery@example.test"));
  assert.ok(!visible.includes("cached@example.test"));
  assert.ok(visible.includes("Buyer"));
});
