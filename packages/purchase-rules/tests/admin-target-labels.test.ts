import test from "node:test";
import assert from "node:assert/strict";
import { resourceLabel, resourcePath, resourceRecord } from "../src/admin/routes/settings/purchase-rules/resource-label";

test("purchase audiences and variants use merchant-readable names", () => {
  assert.equal(resourceLabel("company", { id: "comp_opaque", name: "Northstar Supply" }), "Northstar Supply");
  assert.equal(resourceLabel("group", { id: "group_opaque", name: "Wholesale customers" }), "Wholesale customers");
  assert.equal(resourceLabel("product", { id: "prod_opaque", title: "Work gloves" }), "Work gloves");
  assert.equal(resourceLabel("variant", { id: "variant_opaque", title: "Medium", sku: "GLOVE-M" }), "Medium · GLOVE-M");
});

test("resource detail names retain native ownership and product variant scope", () => {
  assert.equal(resourcePath("variant", "variant_m", "prod_gloves"), "/admin/products/prod_gloves/variants/variant_m");
  assert.equal(resourcePath("variant", "variant_m"), null);
  assert.equal(resourcePath("cart", "cart_actual"), "/admin/b2b/carts/cart_actual");
  assert.equal(resourceRecord("company", "comp_expected", { company: { id: "comp_other", name: "Another company" } }), null);
  assert.equal(resourceRecord("group", "group_expected", { company_group: { id: "group_expected", name: "Wholesale customers" } })?.name, "Wholesale customers");
  assert.equal(resourceLabel("company", { id: "comp_no_name" }), "Company");
});

test("cart exception targets identify the company and contact instead of an opaque ID", () => {
  assert.equal(resourceLabel("cart", { id: "cart_actual", company: { name: "Northstar Supply" }, contact: "buyer@example.test" }), "Northstar Supply · buyer@example.test");
  assert.equal(resourceLabel("cart", { id: "cart_no_contact", company: { name: "Northstar Supply" } }), "Northstar Supply · Company cart");
});
