export const DEMO_COMMERCE_OWNER = "manta-demo-commerce-v1"
export function assertDemoCommerceSeedAllowed(env: Record<string, string | undefined>) {
  if (env.STARTER_DEMO_SEED !== "1") throw new Error("Set STARTER_DEMO_SEED=1 to create synthetic starter fixtures")
  if (env.NODE_ENV === "production") throw new Error("Demo commerce fixtures must not be seeded in production")
}
export type SeedRow = { id: string; metadata?: Record<string, unknown> | null }
export type DemoRule = SeedRow & { rule_key: string; request_key: string; version: number; kind: string; product_id: string | null; currency_code: string | null; audience: string }
export type DemoRuleInput = {
  rule_key: string; name: string; kind: "amount" | "quantity";
  product_id: string | null; currency_code: string | null;
  audience: "all_b2b"; audience_ids: { ids: string[] }; value: string;
  version: 1; reason: string; request_key: string;
}
export type DemoCommerceAdapter = {
  available: { bank: boolean; purchaseRules: boolean; companyCredit: boolean }
  findBankSettings(): Promise<SeedRow[]>
  createBankSettings(data: { scope: "shop"; changed_by: string; settings: { enabled: true; instructions: string; proof_required: true } }): Promise<SeedRow>
  regionProviderIds(): Promise<string[]>
  linkBankProvider(): Promise<void>
  findRuleVersions(key: string, requestKey: string): Promise<DemoRule[]>
  createRule(data: DemoRuleInput): Promise<DemoRule>
  findCreditAccounts(companyId: string): Promise<SeedRow[]>
  openCreditAccount(data: { company_id: string; currency_code: "eur"; opening_balance: number; metadata: Record<string, unknown>; created_by: string | null }): Promise<SeedRow>
}
export type DemoCommerceInput = { region_id: string; product_id: string; company_id: string }
export const DEMO_BANK_INSTRUCTIONS = "FICTITIOUS DEMO ONLY — DO NOT TRANSFER MONEY. Demo bank: Example Bank. Account: DEMO-NOT-A-BANK-ACCOUNT. Upload a synthetic proof; proof is not receipt of funds."
const BANK_PROVIDER = "pp_bank-transfer_bank"

/** A distinct extension seed: it never bootstraps or repairs native infrastructure. */
export async function seedDemoCommerce(adapter: DemoCommerceAdapter, input: DemoCommerceInput) {
  for (const [key, value] of Object.entries(input))
    if (typeof value !== "string" || !value) throw new Error(`Missing demo commerce ${key}`)
  const reason = "Synthetic demo commerce fixture; no real funds or bank account"
  const desired: DemoRuleInput[] = [
    { rule_key: "manta_demo_v1_eur_minimum", name: "Demo B2B minimum order EUR", kind: "amount", product_id: null, currency_code: "eur", value: "75", request_key: `${DEMO_COMMERCE_OWNER}:amount:v1`, audience: "all_b2b", audience_ids: { ids: [] }, version: 1, reason },
    { rule_key: "manta_demo_v1_product_quantity", name: "Demo product minimum quantity", kind: "quantity", product_id: input.product_id, currency_code: null, value: "3", request_key: `${DEMO_COMMERCE_OWNER}:quantity:v1`, audience: "all_b2b", audience_ids: { ids: [] }, version: 1, reason },
  ]
  // Read every reserved identity before the first write. Ownership comes from
  // persisted resources, so deleting a local manifest cannot reclaim a merchant row.
  const settings = adapter.available.bank ? await adapter.findBankSettings() : []
  const providers = adapter.available.bank ? await adapter.regionProviderIds() : []
  const accounts = adapter.available.companyCredit ? await adapter.findCreditAccounts(input.company_id) : []
  const versions = adapter.available.purchaseRules
    ? await Promise.all(desired.map((rule) => adapter.findRuleVersions(rule.rule_key, rule.request_key)))
    : []
  if (settings.length > 1 || accounts.length > 1) throw new Error("Ambiguous demo commerce resource")
  if (accounts[0] && accounts[0].metadata?.starter_fixture !== DEMO_COMMERCE_OWNER)
    throw new Error("Company credit account collision: existing account is not owned by demo commerce")
  for (const [index, rows] of versions.entries()) {
    const rule = desired[index]
    const initial = rows.filter((row) => row.version === 1)
    if (rows.length && (initial.length !== 1 || initial[0].rule_key !== rule.rule_key || initial[0].request_key !== rule.request_key ||
      initial[0].kind !== rule.kind || initial[0].product_id !== rule.product_id ||
      initial[0].currency_code !== rule.currency_code || initial[0].audience !== rule.audience))
      throw new Error(`Demo rule ownership collision: ${rule.rule_key}`)
  }
  let bank: { settings_id: string; settings_preserved: boolean; region_id: string; provider_id: string } | null = null
  if (adapter.available.bank) {
    const row = settings[0] || await adapter.createBankSettings({
      scope: "shop", changed_by: DEMO_COMMERCE_OWNER,
      settings: { enabled: true, instructions: DEMO_BANK_INSTRUCTIONS, proof_required: true },
    })
    if (!providers.includes(BANK_PROVIDER)) await adapter.linkBankProvider()
    bank = { settings_id: row.id, settings_preserved: !!settings[0], region_id: input.region_id, provider_id: BANK_PROVIDER }
  }
  const rules: { id: string; rule_key: string; initial_value: string }[] = []
  if (adapter.available.purchaseRules) {
    for (const [index, rule] of desired.entries()) {
      const row = versions[index].find((item) => item.version === 1) || await adapter.createRule(rule)
      rules.push({ id: row.id, rule_key: rule.rule_key, initial_value: rule.value })
    }
  }
  // Opening balance is written exactly once by the account workflow. A replay
  // never adjusts the current balance, including after holds or consumption.
  const account = adapter.available.companyCredit
    ? accounts[0] || await adapter.openCreditAccount({ company_id: input.company_id, currency_code: "eur", opening_balance: 50, metadata: { starter_fixture: DEMO_COMMERCE_OWNER }, created_by: null })
    : null
  return {
    schema_version: 1, fixture: DEMO_COMMERCE_OWNER,
    region_id: input.region_id, product_id: input.product_id, company_id: input.company_id,
    bank, rules,
    credit: account ? { account_id: account.id, currency_code: "eur", initial_seed_balance: 50 } : null,
    scenarios: { currency_code: "eur", minimum_merchandise_amount: 75, minimum_product_quantity: 3, initial_credit_amount: 50, note: "Synthetic fixtures only. Credit is settlement; it does not lower the merchandise minimum. Select partial credit explicitly before creating the bank session." },
  }
}
