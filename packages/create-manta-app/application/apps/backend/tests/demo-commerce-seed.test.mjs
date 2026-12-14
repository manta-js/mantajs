import assert from "node:assert/strict"
import test from "node:test"
import { seedDemoCommerce, assertDemoCommerceSeedAllowed, DEMO_COMMERCE_OWNER } from "../src/lib/demo-commerce-seed.ts"

function fixture() {
  const state = { settings: [], rules: [], accounts: [], links: [], writes: 0 }
  const adapter = {
    available: { bank: true, purchaseRules: true, companyCredit: true },
    findBankSettings: async () => state.settings,
    createBankSettings: async (data) => { state.writes++; state.settings.push({ id: "settings", ...data }); return state.settings[0] },
    regionProviderIds: async () => ["pp_system_default", ...state.links],
    linkBankProvider: async () => { state.writes++; state.links.push("pp_bank-transfer_bank") },
    findRuleVersions: async (key) => state.rules.filter((r) => r.rule_key === key),
    createRule: async (data) => { state.writes++; const row = { id: `rule_${state.rules.length}`, ...data }; state.rules.push(row); return row },
    findCreditAccounts: async (company) => state.accounts.filter((a) => a.company_id === company),
    openCreditAccount: async (data) => { state.writes++; const row = { id: "account", balance: data.opening_balance, ...data }; state.accounts.push(row); return row },
  }
  const input = { region_id: "region", product_id: "product", company_id: "company" }
  return { state, adapter, input }
}

test("demo extensions create persisted bank settings, purchase constraints and partial EUR credit", async () => {
  const { state, adapter, input } = fixture()
  const manifest = await seedDemoCommerce(adapter, input)
  assert.equal(manifest.fixture, DEMO_COMMERCE_OWNER)
  assert.equal(state.settings[0].settings.enabled, true)
  assert.equal(state.settings[0].settings.proof_required, true)
  assert.match(state.settings[0].settings.instructions, /FICTITIOUS.*DO NOT TRANSFER/i)
  assert.deepEqual(state.links, ["pp_bank-transfer_bank"])
  assert.deepEqual(state.rules.map((r) => [r.kind, r.value, r.currency_code, r.product_id]), [["amount", "75", "eur", null], ["quantity", "3", null, "product"]])
  assert.equal(state.accounts[0].currency_code, "eur")
  assert.equal(state.accounts[0].balance, 50)
})

test("replay preserves consumed credit, merchant settings and later rule versions", async () => {
  const { state, adapter, input } = fixture()
  await seedDemoCommerce(adapter, input)
  state.accounts[0].balance = 5
  state.settings[0].settings = { enabled: false, instructions: "Merchant changed", proof_required: false }
  state.rules.push({ ...state.rules[0], id: "merchant_revision", version: 2, value: "125", request_key: "merchant-edit" })
  const writes = state.writes
  await seedDemoCommerce(adapter, input)
  assert.equal(state.writes, writes)
  assert.equal(state.accounts[0].balance, 5)
  assert.equal(state.settings[0].settings.instructions, "Merchant changed")
  assert.equal(state.rules.at(-1).value, "125")
})

test("preflight rejects unowned account or reserved rule collisions before any write", async () => {
  for (const kind of ["account", "rule"]) {
    const { state, adapter, input } = fixture()
    if (kind === "account") state.accounts.push({ id: "merchant", company_id: "company", currency_code: "eur", metadata: {} })
    else state.rules.push({ id: "merchant", rule_key: "manta_demo_v1_eur_minimum", request_key: "merchant" })
    await assert.rejects(seedDemoCommerce(adapter, input), /collision|owned/i)
    assert.equal(state.writes, 0)
  }
})

test("absent extensions produce no resources or invented capabilities", async () => {
  const { state, adapter, input } = fixture()
  adapter.available = { bank: false, purchaseRules: false, companyCredit: false }
  const manifest = await seedDemoCommerce(adapter, input)
  assert.equal(state.writes, 0)
  assert.equal(manifest.bank, null)
  assert.equal(manifest.credit, null)
  assert.deepEqual(manifest.rules, [])
})

test("explicit seed opt in and nonproduction environment are both required", () => {
  assert.throws(() => assertDemoCommerceSeedAllowed({}), /STARTER_DEMO_SEED/)
  assert.throws(() => assertDemoCommerceSeedAllowed({ STARTER_DEMO_SEED: "1", NODE_ENV: "production" }), /production/)
  assert.doesNotThrow(() => assertDemoCommerceSeedAllowed({ STARTER_DEMO_SEED: "1", NODE_ENV: "test" }))
})

test("merchant bank configuration is preserved on first extension seed", async () => {
  const { state, adapter, input } = fixture()
  state.settings.push({ id: "merchant", settings: { enabled: false, instructions: "Merchant", proof_required: false } })
  const manifest = await seedDemoCommerce(adapter, input)
  assert.equal(state.settings.length, 1)
  assert.equal(state.settings[0].settings.instructions, "Merchant")
  assert.equal(manifest.bank.settings_preserved, true)
})

test("ambiguous seed resources fail before writes and an owned rule cannot be repurposed", async () => {
  for (const kind of ["settings", "accounts", "repurposed-rule"]) {
    const { state, adapter, input } = fixture()
    if (kind === "settings") state.settings.push({ id: "one" }, { id: "two" })
    if (kind === "accounts") state.accounts.push(...["one", "two"].map((id) => ({ id, company_id: "company", metadata: { starter_fixture: DEMO_COMMERCE_OWNER } })))
    if (kind === "repurposed-rule") state.rules.push({ id: "rule", rule_key: "manta_demo_v1_product_quantity", request_key: `${DEMO_COMMERCE_OWNER}:quantity:v1`, version: 1, product_id: "other-product", kind: "quantity" })
    await assert.rejects(seedDemoCommerce(adapter, input), /collision|owned|ambiguous/i)
    assert.equal(state.writes, 0)
  }
})
