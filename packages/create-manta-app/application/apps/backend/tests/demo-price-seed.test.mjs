import assert from "node:assert/strict"
import fs from "node:fs"
import test from "node:test"
import { seedDemoPrices, DEMO_PRICE_OWNER } from "../src/lib/demo-price-seed.ts"
const catalog = JSON.parse(fs.readFileSync(new URL("../src/lib/catalog-seed.json", import.meta.url), "utf8"))

function fixture() {
  const state = { lists: [], writes: 0 }
  const adapter = {
    listPriceLists: async () => state.lists,
    createNativePriceList: async (data) => {
      state.writes++
      const row = { id: `price_list_${state.lists.length}`, ...structuredClone(data) }
      state.lists.push(row)
      return row
    },
  }
  const input = {
    catalog,
    companies: [{ key: "atelier", id: "northstar", name: "Northstar Sports" }, { key: "studio", id: "summit", name: "Summit Outdoor" }],
    products: catalog.products.map((product) => ({ id: `product_${product.id}`, handle: product.id, metadata: { manta_seed: catalog.version }, variants: [{ id: `${product.id}_M` }, { id: `${product.id}_L` }] })),
  }
  return { state, adapter, input }
}

test("native company lists have complete EUR variant prices and distinct B2B audiences", async () => {
  const { state, adapter, input } = fixture()
  const manifest = await seedDemoPrices(adapter, input)
  assert.equal(manifest.price_lists.length, 2)
  assert.equal(state.lists.length, 2)
  for (const [index, list] of state.lists.entries()) {
    assert.equal(list.status, "active")
    assert.equal(list.type, "override")
    assert.deepEqual(list.rules, { commerce_type: ["b2b"], company_audience: [`company:${input.companies[index].id}`] })
    assert.equal(list.metadata.starter_fixture, DEMO_PRICE_OWNER)
    assert.equal(list.prices.length, 8)
    assert(list.prices.every((price) => price.currency_code === "eur" && price.variant_id && price.amount > 0))
  }
  assert.equal(state.lists[0].prices[0].amount, catalog.products[0].tradePrice)
  assert.equal(state.lists[1].prices[0].amount, Math.round(catalog.products[0].tradePrice * 80) / 100)
  assert.notEqual(state.lists[0].prices[0].amount, catalog.products[0].price)
  assert.notEqual(state.lists[0].prices[0].amount, state.lists[1].prices[0].amount)
})

test("replay finds owned native lists after merchant edits and preserves their actual configuration", async () => {
  const { state, adapter, input } = fixture()
  await seedDemoPrices(adapter, input)
  state.lists[0].title = "Merchant renamed"
  state.lists[0].prices[0].amount = 17
  state.lists[0].status = "draft"
  state.lists[0].rules = { commerce_type: ["b2b"], company_audience: ["company:merchant-other"] }
  const before = structuredClone(state.lists)
  await seedDemoPrices(adapter, input)
  assert.equal(state.writes, 2)
  assert.deepEqual(state.lists, before)
})

test("reserved native list title collision is refused before any write", async () => {
  const { state, adapter, input } = fixture()
  state.lists.push({ id: "merchant", title: "Manta demo company terms: studio", metadata: {} })
  await assert.rejects(seedDemoPrices(adapter, input), /collision|owned/i)
  assert.equal(state.writes, 0)
})

test("duplicate owned native list and foreign or missing variant coverage fail closed", async () => {
  for (const kind of ["duplicate", "foreign", "missing-variants", "duplicate-variant"]) {
    const { state, adapter, input } = fixture()
    if (kind === "duplicate") state.lists.push(...["one", "two"].map((id) => ({ id, metadata: { starter_fixture: DEMO_PRICE_OWNER, starter_company_id: "northstar" } })))
    if (kind === "foreign") input.products[3].metadata = {}
    if (kind === "missing-variants") input.products[3].variants = []
    if (kind === "duplicate-variant") input.products[3].variants[0].id = input.products[0].variants[0].id
    await assert.rejects(seedDemoPrices(adapter, input), /collision|owned|variant|coverage|ambiguous/i)
    assert.equal(state.writes, 0)
  }
})
