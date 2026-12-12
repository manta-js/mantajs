import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"
import test from "node:test"
import ts from "typescript"
import * as commerce from "../src/lib/demo-commerce-seed.ts"
import { FIXTURE_OWNER } from "../src/lib/starter-seed.ts"

const backend = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const catalog = JSON.parse(fs.readFileSync(path.join(backend, "src/lib/catalog-seed.json"), "utf8"))

function runtimeFixture() {
  const state = { settings: [], rules: [], accounts: [], openingCalls: 0, providers: ["pp_system_default", "pp_other_merchant"] }
  const bank = {
    listBankTransferSettings: async () => state.settings,
    createBankTransferSettings: async (data) => { const row = { id: "bank-settings", ...data }; state.settings.push(row); return row },
  }
  const purchase = {
    listPurchaseRuleVersions: async (filter) => state.rules.filter((row) => filter.$or.some((entry) => Object.entries(entry).every(([key, value]) => row[key] === value))),
    createPurchaseRuleVersions: async (data) => { const row = { id: `rule_${state.rules.length}`, ...data }; state.rules.push(row); return row },
  }
  const credit = { listCompanyCreditAccounts: async () => state.accounts }
  const query = { graph: async ({ entity }) => ({ data: entity === "product"
    ? [{ id: "product", metadata: { manta_seed: catalog.version } }]
    : [{ id: "region", currency_code: "eur", payment_providers: state.providers.map((id) => ({ id })) }] }) }
  const services = {
    query, bank_transfer: bank, purchase_rules: purchase, companyCredit: credit,
    payment: { listPaymentProviders: async () => [{ id: "pp_bank-transfer_bank", is_enabled: true }] },
    b2b_core: { retrieveCompany: async () => ({ id: "company", metadata: { starter_fixture: FIXTURE_OWNER } }) },
    locking: { execute: async (_key, fn) => fn() },
  }
  const container = { hasRegistration: (name) => name in services, resolve: (name) => services[name] }
  const require = (name) => {
    if (name === "node:crypto") return { createHash: () => ({ update: () => ({ digest: () => "synthetic-fingerprint" }) }) }
    if (name === "@medusajs/framework/utils") return { ContainerRegistrationKeys: { QUERY: "query" }, Modules: { PAYMENT: "payment", LOCKING: "locking" } }
    if (name === "@medusajs/medusa/core-flows") return { updateRegionsWorkflow: () => ({ run: async ({ input }) => { state.providers = input.update.payment_providers } }) }
    if (name === "./catalog-seed.json") return catalog
    if (name === "./starter-seed") return { FIXTURE_OWNER }
    if (name === "./demo-commerce-seed") return commerce
    if (name === "@mantajs/company-credit/workflows") return { openCompanyCreditAccountWorkflow: () => ({ run: async ({ input }) => {
      state.openingCalls++
      const account = { id: "account", ...input, balance: input.opening_balance }
      state.accounts.push(account)
      return { result: account }
    } }) }
    throw new Error(`Unexpected runtime dependency ${name}`)
  }
  const source = fs.readFileSync(path.join(backend, "src/lib/demo-commerce-seed-runtime.ts"), "utf8")
  const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2021, esModuleInterop: true } }).outputText
  const module = { exports: {} }
  new Function("require", "module", "exports", "process", compiled)(require, module, module.exports, { env: { STARTER_DEMO_SEED: "1", NODE_ENV: "test" } })
  return { state, container, run: () => module.exports.seedDemoCommerceRuntime(container, { company_id: "company", region_id: "region" }) }
}

test("runtime persists settings/rules and opens native ledger workflow once while retaining other providers", async () => {
  const { state, run } = runtimeFixture()
  await run()
  assert.deepEqual(state.providers, ["pp_system_default", "pp_other_merchant", "pp_bank-transfer_bank"])
  assert.equal(state.settings[0].scope, "shop")
  assert.equal(state.settings[0].settings.proof_required, true)
  assert.equal(state.rules.length, 2)
  assert(state.rules.every((row) => row.actor_id === "manta_demo_commerce_v1" && row.reason.includes("Synthetic")))
  assert.equal(state.openingCalls, 1)
  assert.equal(state.accounts[0].balance, 50)
  state.accounts[0].balance = 7
  state.settings[0].settings.enabled = false
  await run()
  assert.equal(state.openingCalls, 1)
  assert.equal(state.accounts[0].balance, 7)
  assert.equal(state.settings[0].settings.enabled, false)
  assert.equal(state.rules.length, 2)
})

test("runtime refuses product or company identity collisions before writes", async () => {
  for (const resource of ["product", "company"]) {
    const { state, container, run } = runtimeFixture()
    if (resource === "product") container.resolve("query").graph = async () => ({ data: [{ id: "merchant", metadata: {} }] })
    else container.resolve("b2b_core").retrieveCompany = async () => ({ id: "merchant", metadata: {} })
    await assert.rejects(run(), /ownership collision/)
    assert.equal(state.settings.length, 0)
    assert.equal(state.rules.length, 0)
    assert.equal(state.openingCalls, 0)
  }
})
