import assert from "node:assert/strict"
import fs from "node:fs"
import test from "node:test"
import ts from "typescript"
import * as pricing from "../src/lib/demo-price-seed.ts"
import { assertDemoCommerceSeedAllowed } from "../src/lib/demo-commerce-seed.ts"
import { FIXTURE_OWNER } from "../src/lib/starter-seed.ts"
const catalog = JSON.parse(fs.readFileSync(new URL("../src/lib/catalog-seed.json", import.meta.url), "utf8"))

function fixture(env = { STARTER_DEMO_SEED: "1", NODE_ENV: "test" }) {
  const state = { lists: [], moduleCalls: 0, owned: true, missingLink: false, duplicateLink: false }
  const companies = [{ key: "atelier", id: "northstar", name: "Northstar Sports" }, { key: "studio", id: "summit", name: "Summit Outdoor" }]
  const services = {
    b2b_core: { retrieveCompany: async () => ({ metadata: state.owned ? { starter_fixture: FIXTURE_OWNER } : {} }) },
    locking: { execute: async (_key, fn) => fn() },
    query: { graph: async () => ({ data: catalog.products.map((product) => ({ id: product.id, handle: product.id, metadata: { manta_seed: catalog.version }, variants: [{ id: `${product.id}_M` }] })) }) },
    remoteQuery: async ({ entryPoint, fields, variables }) => {
      assert.equal(entryPoint, "product_variant_price_set")
      assert.deepEqual(fields, ["variant_id", "price_set_id"])
      const links = variables.variant_id.map((id) => ({ variant_id: id, price_set_id: `pset_${id}` }))
      if (state.missingLink) links.pop()
      if (state.duplicateLink) links.push(links[0])
      return links
    },
    pricing: {
      listPriceLists: async () => state.lists,
      createPriceLists: async (data) => {
        state.moduleCalls++
        assert(data.every((list) => list.type === "override" && list.prices.every((price) => typeof price.price_set_id === "string" && !("variant_id" in price))), "Native module receives real price-set IDs and explicit override type")
        const created = data.map((list) => ({ id: `list_${state.lists.length}`, ...structuredClone(list) }))
        state.lists.push(...created)
        return created
      },
    },
  }
  const container = { resolve: (name) => services[name] }
  const require = (name) => {
    if (name === "@medusajs/framework/utils") return { ContainerRegistrationKeys: { QUERY: "query", REMOTE_QUERY: "remoteQuery" }, Modules: { LOCKING: "locking", PRICING: "pricing" }, PriceListStatus: { ACTIVE: "active" }, PriceListType: { OVERRIDE: "override" } }
    if (name === "./catalog-seed.json") return catalog
    if (name === "./demo-commerce-seed") return { assertDemoCommerceSeedAllowed }
    if (name === "./starter-seed") return { FIXTURE_OWNER }
    if (name === "./demo-price-seed") return pricing
    throw new Error(`Unexpected dependency ${name}`)
  }
  const source = fs.readFileSync(new URL("../src/lib/demo-price-seed-runtime.ts", import.meta.url), "utf8")
  const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2021, esModuleInterop: true } }).outputText
  const module = { exports: {} }
  new Function("require", "module", "exports", "process", compiled)(require, module, module.exports, { env })
  return { state, run: () => module.exports.seedDemoPricesRuntime(container, companies) }
}

test("runtime creates native variant prices using the typed native module and leaves merchant edits unchanged on replay", async () => {
  const { state, run } = fixture()
  const manifest = await run()
  assert.equal(state.moduleCalls, 2)
  assert.equal(manifest.price_lists.length, 2)
  assert.equal(state.lists[0].prices[0].amount, catalog.products[0].tradePrice)
  assert.equal(state.lists[0].type, "override")
  assert.equal(state.lists[0].prices[0].price_set_id, `pset_${catalog.products[0].id}_M`)
  assert.deepEqual(state.lists[1].rules, { commerce_type: ["b2b"], company_audience: ["company:summit"] })
  state.lists[0].title = "Merchant terms"
  state.lists[0].prices[0].amount = 17
  await run()
  assert.equal(state.moduleCalls, 2)
  assert.equal(state.lists[0].prices[0].amount, 17)
})

test("runtime refuses production, missing opt in and unowned Company before native price writes", async () => {
  for (const env of [{}, { STARTER_DEMO_SEED: "1", NODE_ENV: "production" }]) {
    const { state, run } = fixture(env)
    await assert.rejects(run())
    assert.equal(state.moduleCalls, 0)
  }
  const { state, run } = fixture()
  state.owned = false
  await assert.rejects(run(), /ownership collision/)
  assert.equal(state.moduleCalls, 0)
})


test("runtime refuses missing or ambiguous native variant-price-set links before writes", async () => {
  for (const flag of ["missingLink", "duplicateLink"]) {
    const { state, run } = fixture()
    state[flag] = true
    await assert.rejects(run(), /native demo variant price-set link/)
    assert.equal(state.moduleCalls, 0)
    assert.equal(state.lists.length, 0)
  }
})
