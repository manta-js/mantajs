import assert from "node:assert/strict"
import test from "node:test"
import { priceListConfigurationRules } from "../src/lib/commerce-space/price-list-configuration.ts"

test("the native rules form never round-trips the managed union audience token", () => {
  assert.deepEqual(priceListConfigurationRules("b2b", { "customer.groups.id": ["legacy"], company_audience: ["company:A", "group:G"], commerce_type: ["b2b"], region_id: ["region"] }, [], true), { region_id: ["region"] })
})

const legacy = { "customer.groups.id": ["personal_group"], company_id: ["company"], commerce_type: ["b2b"], "sales_channel_id": ["channel"] }
test("a business dates or Company availability edit does not replace existing price-list rules", () => {
  assert.equal(priceListConfigurationRules("b2b", legacy, [], false), undefined)
  assert.equal(priceListConfigurationRules("b2b", { "sales_channel_id": ["channel"] }, [], false), undefined)
  assert.deepEqual(legacy["customer.groups.id"], ["personal_group"])
})
test("only explicit removal drops the legacy personal condition while retaining unrelated native rules", () => {
  assert.deepEqual(priceListConfigurationRules("b2b", legacy, [], true), { sales_channel_id: ["channel"] })
  assert.deepEqual(legacy["customer.groups.id"], ["personal_group"])
  assert.deepEqual(legacy.company_id, ["company"])
})
test("the personal native editor still replaces its customer-group condition and preserves other native rules", () => {
  assert.deepEqual(priceListConfigurationRules("b2c", legacy, ["new_group"], false), { "customer.groups.id": ["new_group"], sales_channel_id: ["channel"] })
  assert.deepEqual(priceListConfigurationRules("b2c", legacy, [], false), { sales_channel_id: ["channel"] })
})
