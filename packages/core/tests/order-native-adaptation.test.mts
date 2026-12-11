import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { adaptCoreOrders } from "../build/generation/adapt-core-orders.mts";
const file = new URL("../../dashboard/src/routes/orders/order-detail/components/order-customer-section/order-customer-section.tsx", import.meta.url);
const source = await readFile(file, "utf8");
test("Company identity replaces native Customer rows inside the existing native section, retaining addresses and permitted actions", () => {
  const adapted = adaptCoreOrders(file.pathname, source, "/core");
  assert.ok(adapted.includes("<OrderCompanyIdentity order={order} />"));
  assert.ok(!adapted.includes("<CustomerInfo.ID"));
  for (const token of ['<CustomerInfo.Addresses data={order} />', 'permissions={["customer:read", "customer_address:read"]} requireAll', 'to: "shipping-address"', 'to: "billing-address"', 'to: `email`', 'if (canUpdateOrders && canReadContact)', 'const canTransfer = false']) assert.ok(adapted.includes(token), token);
});
test("native drift refuses generation and unrelated screens are unchanged", () => {
  assert.throws(() => adaptCoreOrders(file.pathname, "changed native source", "/core"), /Native Orders adaptation changed/);
  assert.equal(adaptCoreOrders("/native/routes/promotions/detail.tsx", source, "/core"), source);
});
test("native detail exposes Company with Order read while retaining the customer-address boundary",async()=>{
  const detail=new URL("../../dashboard/src/routes/orders/order-detail/order-detail.tsx",import.meta.url);
  const adapted=adaptCoreOrders(detail.pathname,await readFile(detail,"utf8"),"/core");
  assert.ok(adapted.includes('<PermissionGuard permission="order:read">\n                <OrderCustomerSection'));
  assert.ok(!adapted.includes('<PermissionGuard permission="customer:read">\n                <OrderCustomerSection'));
});
test("Company cell opt-out prevents nested anchors without changing other native row links",async()=>{
  const root=new URL("../../dashboard/src/components/table/data-table/data-table-root/data-table-root.tsx",import.meta.url);
  const source=await readFile(root,"utf8");
  const adapted=adaptCoreOrders(root.pathname,source,"/core");
  assert.ok(adapted.includes('typeof skipRowLink === "function" ? skipRowLink(row) : skipRowLink'));
  assert.ok(adapted.includes('const shouldRenderAsLink = !!to && !isSelectCell'));
  assert.ok(adapted.includes('data-row-link'));
});

test("Company link permissions stay reactive and a denied link leaves native Order row navigation",async()=>{
  const columns=new URL("../../dashboard/src/hooks/table/columns/use-order-table-columns.tsx",import.meta.url);
  const adapted=adaptCoreOrders(columns.pathname,await readFile(columns,"utf8"),"/core");
  assert.match(adapted,/canReadCompanies && !!companyOrderIdentity\(row.original\).companyLink/);
  assert.ok(adapted.includes("[canReadCustomers, canReadSalesChannels, canReadCompanies, t]"));
});
