import test from "node:test";
import assert from "node:assert/strict";
import {
  allowedCommerceField,
  fieldFamily,
  rejectCrossCommerceFields,
} from "../src/lib/commerce-fields.ts";

test("route families follow the resource behind the path", () => {
  assert.equal(fieldFamily("/admin/customers"), "customer");
  assert.equal(fieldFamily("/admin/customers/cus_1"), "customer");
  assert.equal(fieldFamily("/admin/customers/export"), "customer");
  assert.equal(fieldFamily("/admin/b2b/buyers/cus_1"), "customer");
  assert.equal(fieldFamily("/admin/b2b/companies/A/buyer-candidates"), "customer");
  assert.equal(fieldFamily("/admin/customer-groups/g"), "group");
  assert.equal(fieldFamily("/admin/orders/order_1"), "order");
  assert.equal(fieldFamily("/admin/draft-orders"), "order");
  assert.equal(fieldFamily("/admin/b2b/orders/export"), "order");
  assert.equal(fieldFamily("/admin/returns/ret_1"), "record");
  assert.equal(fieldFamily("/admin/products"), "record");
});

test("cross-commerce expansions are refused", () => {
  for (const [field, root] of [
    ["orders.customer.orders.id", "customer"],
    ["*orders.customer.orders", "customer"],
    ["+orders.customer.groups.customers.id", "customer"],
    ["groups.customers.orders.customer.orders.id", "customer"],
    ["b2b_buyers.owning_company.order_contexts.order.id", "customer"],
    ["addresses.customer.orders.id", "customer"],
    ["customer.orders.id", "order"],
    ["*customer.orders", "order"],
    ["customer.groups.customers.id", "order"],
    ["b2b_context.owning_company.order_contexts.order_id", "order"],
    ["customers.orders.customer.orders.id", "group"],
    ["order.customer.orders.id", "record"],
    ["orders.id", "record"],
    ["customers.id", "record"],
  ] as const)
    assert.equal(allowedCommerceField(field, root), false, `${root}: ${field}`);
});

test("native default and direct expansions stay available", () => {
  for (const [field, root] of [
    ["id", "customer"],
    ["*orders", "customer"],
    ["orders.id", "customer"],
    ["orders.customer.id", "customer"],
    ["*groups", "customer"],
    ["groups.customers.id", "customer"],
    ["*groups.customers.orders", "customer"],
    ["metadata.orders", "customer"],
    ["+customer.*", "order"],
    ["customer.groups.id", "order"],
    ["*items.variant.product", "order"],
    ["*customers", "group"],
    ["order.customer.email", "record"],
    ["*order", "record"],
    ["*variants.prices", "record"],
  ] as const)
    assert.equal(allowedCommerceField(field, root), true, `${root}: ${field}`);
});

test("the middleware refuses before the native chain with a 400 error", async () => {
  let reached = false;
  const run = (originalUrl: string, fields: unknown) =>
    rejectCrossCommerceFields(
      { originalUrl, query: { fields } } as any,
      {} as any,
      (() => void (reached = true)) as any,
    );
  await assert.rejects(run("/admin/customers/cus_1?fields=x", "id,orders.customer.orders.id"), {
    type: "invalid_data",
    message: /orders\.customer\.orders\.id/,
  });
  await assert.rejects(run("/admin/orders/order_1", ["id", "customer.orders.id"]), {
    type: "invalid_data",
  });
  assert.equal(reached, false);
  await run("/admin/orders", "+customer.*,*items");
  await run("/admin/orders", undefined);
  assert.equal(reached, true);
});
