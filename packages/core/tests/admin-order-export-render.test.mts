// Real adapted native list/filter/query; backend and table rendering are boundaries.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import test from "node:test";
import { build, stop } from "esbuild";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import { adaptCoreOrders } from "../build/generation/adapt-core-orders.mts";
import { readFile } from "node:fs/promises";

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const core = path.join(root,"packages/core/src/admin/commerce");
const native = path.join(root,"packages/dashboard/src");
declare global { var __ordersParity: { query?: any; table?: any; space: "b2b"|"b2c"; permissions?: string[]; salesInstalled?: boolean;  } }
async function bundle(entry: string) {
  const queryEntry = entry.endsWith("use-order-table-query.tsx");
  const result = await build({...(queryEntry ? {stdin:{contents:`export {useOrderTableQuery} from ${JSON.stringify(entry)}; export {CompanyOrdersProvider} from ${JSON.stringify(path.join(core,"company-order-scope.tsx"))};`,loader:"tsx" as const,resolveDir:root}} : {entryPoints:[entry]}),bundle:true,write:false,format:"esm",platform:"node",jsx:"automatic",plugins:[{name:"native-boundaries",setup(builder){
    builder.onResolve({filter:/^(react(?:\/jsx-runtime)?|react-router-dom|@medusajs\/ui)$/}, args=>({path:pathToFileURL(require.resolve(args.path)).href,external:true}));
    builder.onResolve({filter:/^@medusajs\/dashboard\/hooks$/},()=>({path:"host-permissions",namespace:"boundary"}));
    builder.onResolve({filter:/react-i18next/},()=>({path:"translation",namespace:"boundary"}));
    builder.onResolve({filter:/commerce-space-provider/},()=>({path:"space",namespace:"boundary"}));
    builder.onResolve({filter:/components\/table\/data-table\/data-table$/},()=>({path:"table",namespace:"boundary"}));
    builder.onResolve({filter:/hooks\/use-data-table$/},()=>({path:"instance",namespace:"boundary"}));
    builder.onResolve({filter:/hooks\/table\/filters$/},()=>({path:path.join(native,"hooks/table/filters/use-order-table-filters.tsx")}));
    builder.onResolve({filter:/use-order-sales-filter(?:\.ts)?$/},()=>({path:"sales-filter",namespace:"boundary"}));
    builder.onResolve({filter:/api\/orders$/},()=>({path:"orders",namespace:"boundary"}));
    builder.onResolve({filter:/api\/regions$/},()=>({path:"regions",namespace:"boundary"}));
    builder.onResolve({filter:/api\/sales-channels$/},()=>({path:"channels",namespace:"boundary"}));
    builder.onResolve({filter:/lib\/client$/},()=>({path:"client",namespace:"boundary"}));
    builder.onResolve({filter:/use-resource-permissions$/},()=>({path:"permissions",namespace:"boundary"}));
    builder.onResolve({filter:/^[^./]/},args=>({path:args.path.startsWith("node:")?args.path:pathToFileURL(require.resolve(args.path)).href,external:true}));
    builder.onLoad({filter:/(?:use-order-table-(?:filters|columns|query)\.tsx|order-customer-section\.tsx)$/},async args=>({contents:adaptCoreOrders(args.path,await readFile(args.path,"utf8"),core),loader:"tsx",resolveDir:path.dirname(args.path)}));
    builder.onLoad({filter:/.*/,namespace:"boundary"},args=>({loader:"js",contents:
      args.path==="sales-filter" ? 'export const useOrderSalesFilter=()=>globalThis.__ordersParity.salesInstalled?{key:"portfolio",label:"Portfolio",type:"select",multiple:false,options:[{label:"All orders",value:"all"},{label:"My orders",value:"mine"}]}:undefined;'
      :args.path==="host-permissions" ? 'export const usePermissions=()=>({hasPermission:p=>!globalThis.__ordersParity.permissions||globalThis.__ordersParity.permissions.includes(p)});export const PermissionGuard=({children,permission})=>!globalThis.__ordersParity.permissions||globalThis.__ordersParity.permissions.includes(permission)?children:null;'
      :args.path==="translation" ? 'export const getI18n=()=>({t:(_key,options)=>options.defaultValue});export const useTranslation=()=>({t:key=>({"actions.export":"Export","orders.domain":"Orders"}[key]||key),i18n:{language:"en"}});'
      :args.path==="space" ? 'export const useCommerceSpace=()=>({space:globalThis.__ordersParity.space});export const useSpacePath=()=>path=>"/b2b"+path;'
      :args.path==="table" ? 'export const _DataTable=props=>{globalThis.__ordersParity.table=props;return null;};'
      :args.path==="instance" ? 'export const useDataTable=()=>({table:{}});'
      :args.path==="orders" ? 'export const useOrders=query=>{globalThis.__ordersParity.query=query;return {orders:[],count:0,isLoading:false};};'
      :args.path==="regions" ? 'export const useRegions=()=>({regions:[{id:"reg_A",name:"Region A"}]});'
      :args.path==="channels" ? 'export const useSalesChannels=()=>({sales_channels:[{id:"channel_A",name:"Channel A"}]});'
      :args.path==="client" ? 'export const sdk={client:{fetch:async()=>({companies:[],count:0})}};'
      :'export const useCustomerPermissions=()=>({canRead:!globalThis.__ordersParity.permissions||globalThis.__ordersParity.permissions.includes("customer:read")});export const useSalesChannelPermissions=()=>({canRead:true});',
    }));
  }}]});
  return import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString("base64")}`);
}
const list = await bundle(path.join(native,"routes/orders/order-list/components/order-list-table/order-list-table.tsx"));
const query = await bundle(path.join(native,"hooks/table/query/use-order-table-query.tsx"));
stop();
function render(url:string, permissions?: string[]) {
  globalThis.__ordersParity={space:"b2b",permissions};
  return renderToStaticMarkup(React.createElement(MemoryRouter,{initialEntries:[url]},React.createElement(Routes,null,React.createElement(Route,{path:"/b2b/orders",element:React.createElement(list.OrderListTable)}))));
}
test("B2B list retains native toolbar filters and adds Company within the same filter set",()=>{
  const html=render("/b2b/orders?company_id=company_later&region_id=reg_A&sales_channel_id=channel_A&created_at=%7B%22%24gte%22%3A%222026-01-01%22%7D&status=pending&q=Canvas&order=display_id&offset=20");
  const state=globalThis.__ordersParity;
  assert.deepEqual(state.table.filters.map((filter:any)=>filter.key),["company_id","region_id","sales_channel_id","created_at","updated_at"]);
  assert.deepEqual(state.query.company_id,"company_later");assert.deepEqual(state.query.region_id,["reg_A"]);assert.deepEqual(state.query.sales_channel_id,["channel_A"]);
  assert.deepEqual(state.query.created_at,{$gte:"2026-01-01"});assert.deepEqual(state.query.status,["pending"]);assert.equal(state.query.q,"Canvas");
  assert.deepEqual(state.table.columns.map((column:any)=>column.accessorKey||column.id),["display_id","created_at","company","customer","sales_channel","payment_status","fulfillment_status","total","country"]);
  assert.equal(state.table.columns.find((column:any)=>column.id==="company").meta?.disableRowLink,undefined);
  assert.equal(state.table.search,true);assert.equal(state.table.pagination,true);assert.equal(state.table.pageSize,20);
  assert.deepEqual(state.table.orderBy.map((sort:any)=>sort.key),["display_id","created_at","updated_at"]);
  assert.doesNotMatch(html,/Company purchases only|Filter by company|Create order/);
  const href=html.match(/href="([^"]+)"[^>]*>Export/);assert.ok(href);
  const exportURL=new URL(href[1].replaceAll("&amp;","&"),"https://admin.test");assert.equal(exportURL.pathname,"/b2b/orders/export");
  assert.equal(exportURL.searchParams.get("company_id"),"company_later");assert.equal(exportURL.searchParams.get("q"),"Canvas");
  assert.equal(state.table.navigateTo({original:{id:"order_A"}}),"/b2b/orders/order_A");
});
test("native B2C query ignores Company/status and B2B query keeps prefixed filters",()=>{
  for(const space of ["b2c","b2b"] as const){
    globalThis.__ordersParity={space};let result:any;
    function Probe(){result=query.useOrderTableQuery({prefix:"orders"});return null;}
    renderToStaticMarkup(React.createElement(MemoryRouter,{initialEntries:["/orders?orders_company_id=company_A&orders_status=pending&orders_region_id=reg_A"]},React.createElement(Probe)));
    assert.deepEqual(result.searchParams.region_id,["reg_A"]);
    assert.equal(Object.hasOwn(result.searchParams,"company_id"),space==="b2b");
    assert.equal(Object.hasOwn(result.raw,"company_id"),space==="b2b");
    if(space==="b2b")assert.equal(result.searchParams.company_id,"company_A");
  }
});
test("Company column/filter do not require native Customer read permission",()=>{
  render("/b2b/orders",["order:read","b2b_company:read"]);
  assert.ok(globalThis.__ordersParity.table.columns.some((column:any)=>column.id==="company"));
  assert.ok(globalThis.__ordersParity.table.filters.some((filter:any)=>filter.key==="company_id"));
});
test("orders-only roles retain native Orders columns and row navigation without an unavailable Company filter",()=>{
  render("/b2b/orders",["order:read"]);
  assert.ok(!globalThis.__ordersParity.table.filters.some((filter:any)=>filter.key==="company_id"));
  const companyColumn = globalThis.__ordersParity.table.columns.find((column:any)=>column.id==="company");
  assert.ok(companyColumn);
  assert.equal(companyColumn.meta?.disableRowLink,undefined);
  assert.equal(globalThis.__ordersParity.table.navigateTo({original:{id:"order_A"}}),"/b2b/orders/order_A");
});

test("native Orders query keeps the visible Sales filter for B2B only",()=>{
  for(const space of ["b2c","b2b"] as const){
    globalThis.__ordersParity={space};let result:any;
    function Probe(){result=query.useOrderTableQuery({});return null;}
    renderToStaticMarkup(React.createElement(MemoryRouter,{initialEntries:["/orders?portfolio=mine&offset=20"]},React.createElement(Probe)));
    assert.equal(result.searchParams.portfolio,space==="b2b"?"mine":undefined);
    assert.equal(result.searchParams.offset,20);
  }
});

test("Sales joins the real native FilterMenu only when its optional hook is available",()=>{
  globalThis.__ordersParity={space:"b2b",permissions:["order:read"],salesInstalled:true};
  renderToStaticMarkup(React.createElement(MemoryRouter,{initialEntries:["/b2b/orders?portfolio=mine"]},React.createElement(list.OrderListTable)));
  assert.deepEqual(globalThis.__ordersParity.table.filters.filter((filter:any)=>filter.key==="portfolio").map((filter:any)=>filter.options.map((option:any)=>option.value)),[["all","mine"]]);
  assert.equal(globalThis.__ordersParity.query.portfolio,"mine");
});
test("fixed Company Orders never inherit the global Sales URL filter",()=>{
  globalThis.__ordersParity={space:"b2b"};let result:any;
  function Probe(){result=query.useOrderTableQuery({prefix:"cmpord"});return null;}
  renderToStaticMarkup(React.createElement(MemoryRouter,{initialEntries:["/b2b/companies/A?portfolio=mine&cmpord_portfolio=mine&cmpord_q=Canvas"]},React.createElement(query.CompanyOrdersProvider,{companyId:"A"},React.createElement(Probe))));
  assert.equal(result.searchParams.portfolio,undefined);assert.equal(result.raw.portfolio,undefined);assert.equal(result.searchParams.q,"Canvas");
});
