import assert from "node:assert/strict"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { createRequire } from "node:module"
import { fileURLToPath } from "node:url"
import test from "node:test"
import ts from "typescript"

const require = createRequire(import.meta.url)
const company = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const profiles = [company]
function loadTs(file, resolve, environment) {
  const module = { exports: {} }
  const code = ts.transpileModule(fs.readFileSync(file, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2021 } }).outputText
  new Function("require", "module", "exports", "process", code)(resolve, module, module.exports, { env: environment })
  return module.exports
}
function migration(profile, environment, stores = [], regions = []) {
  const writes = [], logs = []
  const read = value => { if (value instanceof Error) throw value; return value }
  const services = {
    logger: { info: value => logs.push(value) },
    store: { listStores: async () => read(stores) },
    region: { listRegions: async () => read(regions) },
    link: {}, query: {}, fulfillment: {},
  }
  const resolve = id => {
    if (id === "../lib/demo-initialization") return loadTs(path.join(profile, "src/lib/demo-initialization.ts"), () => { throw new Error("Unexpected guard dependency") }, environment)
    if (id === "../lib/region-store-policies") return { DEFAULT_REGION_STORE_POLICIES: {} }
    if (id === "@medusajs/framework/utils") return { ContainerRegistrationKeys: { LOGGER: "logger", LINK: "link", QUERY: "query" }, ModuleRegistrationName: { FULFILLMENT: "fulfillment" }, Modules: { STORE: "store", REGION: "region" } }
    if (id === "@medusajs/medusa/core-flows") return new Proxy({}, { get: (_target, name) => () => ({ run: async () => { writes.push(name); throw new Error("FIRST_INITIALIZATION_WRITE") } }) })
    throw new Error(`Unexpected migration import: ${id}`)
  }
  const entry = loadTs(path.join(profile, "src/migration-scripts/initial-data-seed.ts"), resolve, environment).default
  return { writes, logs, run: () => entry({ container: { resolve: key => { assert(key in services, `Unexpected service ${key}`); return services[key] } } }) }
}

for (const profile of profiles) {
  const name = path.basename(profile)
  test(`${name}: initial migration never writes without explicit demo opt-in or in production`, async () => {
    for (const environment of [{}, { STARTER_DEMO_SEED: "0" }, { STARTER_DEMO_SEED: "true" }, { STARTER_DEMO_SEED: "1", NODE_ENV: "production" }]) {
      const f = migration(profile, environment)
      await f.run()
      assert.deepEqual(f.writes, [])
      assert(f.logs.some(message => /Skipping demo initialization/.test(message)))
    }
  })
  test(`${name}: existing Store or Region is preserved even with explicit opt-in`, async () => {
    for (const [stores, regions] of [[[{ id: "merchant-store" }], []], [[], [{ id: "merchant-region" }]], [[{ id: "store" }], [{ id: "region" }]]]) {
      const f = migration(profile, { STARTER_DEMO_SEED: "1", NODE_ENV: "development" }, stores, regions)
      await f.run()
      assert.deepEqual(f.writes, [])
      assert(f.logs.some(message => /existing .* data was preserved/.test(message)))
    }
  })
  test(`${name}: explicit non-production empty demo reaches its first native initialization workflow`, async () => {
    const f = migration(profile, { STARTER_DEMO_SEED: "1", NODE_ENV: "development" })
    // Stop at the actual entrypoint's first write, rather than mocking the full
    // native seed or claiming that all initialization steps were integrated.
    await assert.rejects(f.run, /FIRST_INITIALIZATION_WRITE/)
    assert.deepEqual(f.writes, ["createSalesChannelsWorkflow"])
  })
  test(`${name}: failed or malformed emptiness reads fail closed before writes`, async () => {
    for (const [stores, regions] of [[new Error("store read unavailable"), []], [null, []], [[], new Error("region read unavailable")], [[], {}]]) {
      const f = migration(profile, { STARTER_DEMO_SEED: "1" }, stores, regions)
      await assert.rejects(f.run)
      assert.deepEqual(f.writes, [])
    }
  })
}

function nativeDefaults() {
  return {
    region: [], product: [],
    store: [{ id: "store_native", name: "Medusa Store", default_sales_channel_id: "sc_native", default_region_id: null, default_location_id: null, metadata: null, supported_currencies: [{ currency_code: "eur", is_default: true }], supported_locales: [] }],
    sales_channel: [{ id: "sc_native", name: "Default Sales Channel", description: "Created by Medusa", is_disabled: false, metadata: null }],
    api_key: [{ id: "apk_native", title: "Default Publishable API Key", type: "publishable", created_by: "", revoked_at: null, revoked_by: null, sales_channels: [{ id: "sc_native" }] }],
    stock_location: [], tax_region: [], fulfillment_set: [],
    shipping_profile: [{ id: "sp_native", name: "Default Shipping Profile", type: "default", metadata: null }], shipping_option: [],
  }
}
function bootstrap(profile, environment, data = nativeDefaults()) {
  const writes = [], reads = [], logs = []
  const services = {
    logger: { info: value => logs.push(value) },
    query: { graph: async ({ entity }) => { reads.push(entity); if (data[entity] instanceof Error) throw data[entity]; return { data: data[entity] } } },
    link: {}, fulfillment: {}, payment: { listPaymentProviders: async () => [{ id: "pp_system_default", is_enabled: true }] },
  }
  const resolve = id => {
    if (id === "../lib/demo-initialization") return loadTs(path.join(profile, "src/lib/demo-initialization.ts"), resolve, environment)
    if (id === "../migration-scripts/initial-data-seed") return loadTs(path.join(profile, "src/migration-scripts/initial-data-seed.ts"), resolve, environment)
    if (id === "../lib/region-store-policies") return { DEFAULT_REGION_STORE_POLICIES: {} }
    if (id === "@medusajs/framework/utils") return { ContainerRegistrationKeys: { LOGGER: "logger", LINK: "link", QUERY: "query" }, ModuleRegistrationName: { FULFILLMENT: "fulfillment" }, Modules: { PAYMENT: "payment" } }
    if (id === "@medusajs/medusa/core-flows") return new Proxy({}, { get: (_target, name) => () => ({ run: async () => { writes.push(name); throw new Error("FIRST_BOOTSTRAP_WRITE") } }) })
    throw new Error(`Unexpected bootstrap import: ${id}`)
  }
  const entry = loadTs(path.join(profile, "src/scripts/bootstrap-demo.ts"), resolve, environment).default
  return { writes, reads, logs, run: () => entry({ container: { resolve: key => { assert(key in services, `Unexpected service ${key}`); return services[key] } } }) }
}
for (const profile of profiles) {
  const name = path.basename(profile)
  test(`${name}: explicit bootstrap validates the native skeleton before its first initialization write`, async () => {
    const data = nativeDefaults(), before = structuredClone(data)
    const f = bootstrap(profile, { STARTER_DEMO_SEED: "1", NODE_ENV: "development" }, data)
    await assert.rejects(f.run, /FIRST_BOOTSTRAP_WRITE/)
    assert.deepEqual(f.writes, ["createRegionsWorkflow"])
    assert.deepEqual(data, before)
  })
  test(`${name}: bootstrap refuses missing opt-in or production before reads or writes`, async () => {
    for (const env of [{}, { STARTER_DEMO_SEED: "true" }, { STARTER_DEMO_SEED: "1", NODE_ENV: "production" }]) {
      const f = bootstrap(profile, env)
      await assert.rejects(f.run, /explicitly enabled outside production/)
      assert.deepEqual(f.reads, []); assert.deepEqual(f.writes, [])
    }
  })
  test(`${name}: bootstrap refuses ambiguous, custom or partially initialized native defaults`, async () => {
    const mutations = [
      d => d.store.push({ ...d.store[0], id: "another" }),
      d => d.sales_channel.push({ ...d.sales_channel[0], id: "another" }),
      d => d.api_key.push({ ...d.api_key[0], id: "another" }),
      d => { d.store = [] },
      d => { d.store[0].name = "Merchant Store" },
      d => { d.store[0].metadata = { merchant: true } },
      d => { d.store[0].supported_currencies.push({ currency_code: "usd", is_default: false }) },
      d => { d.store[0].supported_locales = [{ locale_code: "fr-FR" }] },
      d => { d.store[0].default_region_id = "reg_custom" },
      d => { d.store[0].default_location_id = "sloc_custom" },
      d => { d.store[0].default_sales_channel_id = "sc_other" },
      d => { d.sales_channel[0].is_disabled = true },
      d => { d.api_key[0].revoked_at = "2026-01-01" },
      d => { d.api_key[0].sales_channels = [] },
      d => { d.api_key[0].sales_channels = [{ id: "sc_other" }] },
      d => d.stock_location.push({ id: "partial" }),
      d => d.tax_region.push({ id: "partial" }),
      d => d.fulfillment_set.push({ id: "partial" }),
      d => d.product.push({ id: "partial" }),
      d => d.shipping_profile.push({ id: "custom", name: "Custom", type: "custom" }),
      d => { d.shipping_profile[0].name = "Merchant Profile" },
      d => d.shipping_option.push({ id: "partial" }),
    ]
    for (const mutate of mutations) {
      const data = nativeDefaults(); mutate(data)
      const before = structuredClone(data), f = bootstrap(profile, { STARTER_DEMO_SEED: "1" }, data)
      await assert.rejects(f.run, /bootstrap refused/)
      assert.deepEqual(f.writes, []); assert.deepEqual(data, before)
    }
  })
  test(`${name}: bootstrap preserves existing regions and fails closed on unavailable or malformed reads`, async () => {
    const existing = nativeDefaults(); existing.region = [{ id: "existing" }]
    const replay = bootstrap(profile, { STARTER_DEMO_SEED: "1" }, existing)
    await replay.run(); assert.deepEqual(replay.writes, [])
    assert(replay.logs.some(log => /existing Region data preserved/.test(log)))
    for (const entity of Object.keys(nativeDefaults())) {
      for (const value of [null, new Error("read unavailable")]) {
        const data = nativeDefaults(); data[entity] = value
        const f = bootstrap(profile, { STARTER_DEMO_SEED: "1" }, data)
        await assert.rejects(f.run); assert.deepEqual(f.writes, [])
      }
    }
  })
}
