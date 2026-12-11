import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { fixedCompanyOrderQuery, companyOrderExportPath } from "../src/admin/commerce/company-order-query.ts";
import { adaptCoreOrders, adaptCompanyOrdersSource } from "../build/generation/adapt-core-orders.mts";

test("Company profile filters cannot replace its Company from a foreign URL or query",()=>{
  const supplied={company_id:"foreign",q:"Canvas",region_id:["reg"],offset:20,limit:20};
  assert.deepEqual(fixedCompanyOrderQuery(supplied,"company_bound"),{...supplied,company_id:"company_bound"});
  assert.equal(supplied.company_id,"foreign");
  assert.throws(()=>fixedCompanyOrderQuery(supplied,""),/Company is required/);
});
test("Company export fixes attribution and native filters while dropping list page bounds",()=>{
  const result=new URL(companyOrderExportPath({company_id:"foreign",q:"Canvas & bag",region_id:"reg",offset:20,limit:20,order:"display_id"},"bound/a"),"https://admin.test");
  assert.equal(result.pathname,"/b2b/companies/bound%2Fa/export");
  assert.deepEqual(Object.fromEntries(result.searchParams),{company_id:"bound/a",q:"Canvas & bag",region_id:"reg",order:"display_id"});
});
test("Company section reuses the actual native order table, columns, filters and detail links",async()=>{
  const native=new URL("../../dashboard/src/",import.meta.url);
  const table=new URL("routes/orders/order-list/components/order-list-table/order-list-table.tsx",native);
  const original=await readFile(table,"utf8");
  const adapted=adaptCoreOrders(table.pathname,original,"/core");
  for(const token of ['useOrderTableColumns({ exclude: companyId ? ["company"] : [] })','const filters = useOrderTableFilters()','companyId ? fixedCompanyOrderQuery(searchParams, companyId) : searchParams','prefix={prefix}','navigateTo={(row) => spacePath(`/orders/${row.original.id}`)}','companyId ? companyOrderExportPath(raw, companyId)','{!companyId && <Outlet />}'])assert.ok(adapted.includes(token),token);
  assert.doesNotMatch(adapted,/Create order|create-order|ResourcePicker/);
  const template=await readFile(new URL("../src/admin/commerce/company-orders-native.tsx.source",import.meta.url),"utf8");
  const generated=adaptCompanyOrdersSource(template,native.pathname);
  assert.ok(generated.includes("routes/orders/order-list/components/order-list-table/order-list-table"));
  assert.ok(generated.includes("key={companyId}"));
  assert.ok(generated.includes("<OrderListTable />"));
});

test("Company export is registered under Company so native modal success and cancel keep its context",async()=>{
  const page=await readFile(new URL("../src/admin/routes/b2b/companies/[id]/@export/page.tsx",import.meta.url),"utf8");
  assert.match(page,/default, handle/);
  assert.match(page,/orders\/@export\/page/);
});
