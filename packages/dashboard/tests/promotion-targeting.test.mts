import assert from "node:assert/strict"
import test from "node:test"
import { isBusinessOnlyPromotion } from "../src/lib/commerce-space/promotion-targeting.ts"
const context = (...values: string[]) => ({ attribute: "commerce_type", values: values.map((value) => ({ value })) })
test("business campaigns offer Company and Company group promotions", () => {
  for (const attribute of ["company_id", "company_group_ids", "company_audience"])
    assert.ok(isBusinessOnlyPromotion({ rules: [{ attribute, values: [{ value: "target" }] }] }))
  assert.ok(isBusinessOnlyPromotion({ rules: [context("b2b")] }))
})
test("shared or personal promotions cannot consume business-only campaign budgets", () => {
  for (const rules of [[], [context("b2c")], [context("b2c", "b2c")], [context("b2b", "b2c")]])
    assert.equal(isBusinessOnlyPromotion({ rules }), false)
})
