import assert from "node:assert/strict"
import test from "node:test"
import { loadOfferAudience, offerAudienceSelection } from "../src/lib/commerce-space/offer-audience.ts"

test("editing an existing offer retains targets outside the first selector page", async () => {
  const calls: string[] = []
  const audience = { company_ids: ["company/off-page", "deleted"], company_group_ids: ["group"], commerce_types: ["b2b"] }
  const result = await loadOfferAudience(async <T,>(path: string): Promise<T> => {
    calls.push(path)
    if (path.endsWith("/audience")) return audience as T
    if (path.endsWith("/deleted")) throw Object.assign(new Error("Gone"), { status: 404 })
    return (path.includes("company-groups") ? { company_group: { id: "group", name: "Wholesale" } } : { company: { id: "company/off-page", name: "Off-page Company" } }) as T
  }, "/admin/b2b/price-lists/list/audience")
  assert.equal(result.commerce, "b2b")
  assert.deepEqual(result.companies, [{ id: "company/off-page", name: "Off-page Company" }, { id: "deleted", name: "Deleted company" }])
  assert.ok(calls.includes("/admin/b2b/companies/company%2Foff-page"))
  assert.deepEqual(offerAudienceSelection(result.companies, result.groups), { company_ids: audience.company_ids, company_group_ids: audience.company_group_ids })
})
test("permission and service errors never turn an existing audience into an empty selection", async () => {
  for (const status of [403, 500]) {
    await assert.rejects(loadOfferAudience(async <T,>(path: string): Promise<T> => {
      if (path.endsWith("/audience")) return { company_ids: ["company"], company_group_ids: [] } as T
      throw Object.assign(new Error("Unavailable target"), { status })
    }, "/admin/b2b/promotions/promo/audience"), /Unavailable target/)
  }
})
test("clearing company availability sends explicit empty arrays to the audience API", () => {
  assert.deepEqual(offerAudienceSelection([], []), { company_ids: [], company_group_ids: [] })
})
