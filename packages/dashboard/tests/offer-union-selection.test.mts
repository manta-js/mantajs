import assert from "node:assert/strict"
import test from "node:test"
import * as audience from "../src/lib/commerce-space/offer-audience.ts"

test("search and every page retain fixed union exclusions with a stable group key", () => {
  const first = audience.offerCompanyOptionQuery({ q: "Company", limit: 10, offset: 0 }, ["G2", "G1", "G1"], ["C"])
  const next = audience.offerCompanyOptionQuery({ q: "Company B", limit: 10, offset: 20 }, ["G1", "G2"], ["C", "C"])
  assert.equal(first.exclude_company_group_ids, '["G1","G2"]')
  assert.equal(next.exclude_company_group_ids, first.exclude_company_group_ids)
  assert.equal(next.exclude_company_ids, '["C"]')
  assert.equal(next.q, "Company B"); assert.equal(next.offset, 20)
  assert.notDeepEqual(audience.offerCompanyOptionQuery({}, ["G2"], ["C"]), audience.offerCompanyOptionQuery({}, [], ["C"]), "removing the final covering group must use another query/cache entry")
})
test("opening older direct-plus-group selections never drops IDs or mutates the saved audience", async () => {
  const dto = { company_ids: ["A", "C"], company_group_ids: ["G1"], commerce_types: ["b2b"], companies: [{ id: "A", name: "Company A" }, { id: "C", name: "Company C" }], company_groups: [{ id: "G1", name: "Group G1" }] }
  const original = JSON.stringify(dto)
  const saved = await audience.loadOfferAudience(async <T,>(): Promise<T> => dto as T, "/offer/audience")
  audience.offerCompanyOptionQuery({ offset: 0 }, saved.groups.map(row => row.id), saved.companies.map(row => row.id))
  assert.deepEqual(audience.offerAudienceSelection(saved.companies, saved.groups), { company_ids: ["A", "C"], company_group_ids: ["G1"] })
  assert.equal(JSON.stringify(dto), original)
})
test("current search names persist after moving to another page without changing selected IDs", () => {
  const selected = [{ id: "A", name: "Old Company name" }]
  const renamed = audience.refreshOfferTargets(selected, [{ value: "A", label: "Renamed Company" }])
  const offPage = audience.refreshOfferTargets(renamed, [{ value: "D", label: "Company D" }])
  assert.deepEqual(offPage, [{ id: "A", name: "Renamed Company" }])
  assert.deepEqual(selected, [{ id: "A", name: "Old Company name" }])
})
