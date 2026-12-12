import assert from "node:assert/strict"
import test from "node:test"
import * as audience from "../src/lib/commerce-space/offer-audience.ts"

test("the offer-authorized DTO hydrates off-page targets in one read without directory permissions", async () => {
  const calls: string[] = []
  const dto = { company_ids: ["company/off-page", "unavailable"], company_group_ids: ["group"], commerce_types: ["b2b"], companies: [{ id: "company/off-page", name: "Off-page Company" }], company_groups: [{ id: "group", name: "Wholesale" }] }
  const result = await audience.loadOfferAudience(async <T,>(path: string): Promise<T> => {
    calls.push(path)
    if (!path.endsWith("/audience")) throw Object.assign(new Error("Directory forbidden"), { status: 403 })
    return dto as T
  }, "/admin/b2b/price-lists/list/audience", "Unavailable target")
  assert.equal(result.commerce, "b2b")
  assert.deepEqual(result.companies, [{ id: "company/off-page", name: "Off-page Company" }, { id: "unavailable", name: "Unavailable target" }])
  assert.equal(calls.length, 1)
  assert.deepEqual(audience.offerAudienceSelection(result.companies, result.groups), { company_ids: dto.company_ids, company_group_ids: dto.company_group_ids })
})
test("offer permission and service errors never turn an audience into an empty selection", async () => {
  for (const status of [403, 500]) await assert.rejects(audience.loadOfferAudience(async () => { throw Object.assign(new Error("Offer unavailable"), { status }) }, "/admin/b2b/promotions/promo/audience"), /Offer unavailable/)
})
test("clearing company availability sends explicit empty arrays to the audience API", () => {
  assert.deepEqual(audience.offerAudienceSelection([], []), { company_ids: [], company_group_ids: [] })
})
test("each selector enforces the same hundred-target boundary as the server", () => {
  const rows = Array.from({ length: 101 }, (_, index) => ({ id: String(index), name: String(index) }))
  assert.equal(audience.withinOfferTargetLimit(rows.slice(0, 100), rows.slice(0, 100)), true)
  assert.equal(audience.withinOfferTargetLimit(rows, []), false)
  assert.equal(audience.withinOfferTargetLimit([], rows), false)
})
