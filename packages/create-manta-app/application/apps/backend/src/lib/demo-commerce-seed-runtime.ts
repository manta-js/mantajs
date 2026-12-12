import { createHash } from "node:crypto"
import type { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import { updateRegionsWorkflow } from "@medusajs/medusa/core-flows"
import catalog from "./catalog-seed.json"
import { FIXTURE_OWNER } from "./starter-seed"
import {
  assertDemoCommerceSeedAllowed,
  DEMO_COMMERCE_OWNER,
  seedDemoCommerce,
  type DemoCommerceAdapter,
  type DemoRule,
  type DemoRuleInput,
  type SeedRow,
} from "./demo-commerce-seed"

type BankSettingsInput = Parameters<DemoCommerceAdapter["createBankSettings"]>[0]
type CreditInput = Parameters<DemoCommerceAdapter["openCreditAccount"]>[0]
type BankService = {
  listBankTransferSettings(filter: { scope: string }, config: { take: number }): Promise<SeedRow[]>
  createBankTransferSettings(input: BankSettingsInput): Promise<SeedRow>
}
type RulesService = {
  listPurchaseRuleVersions(filter: { $or: ({ rule_key: string } | { request_key: string })[] }, config: { take: null; order: { version: "ASC" } }): Promise<DemoRule[]>
  createPurchaseRuleVersions(input: DemoRuleInput & { actor_id: string; actor_type: "user"; fingerprint: string }): Promise<DemoRule>
}
type CreditService = {
  listCompanyCreditAccounts(filter: { company_id: string; currency_code: string }, config: { take: number }): Promise<SeedRow[]>
}

/** Called after native infrastructure/catalog and owned Company fixtures exist.
 * It is also callable by a trusted local recipe; it never creates those inputs. */
export async function seedDemoCommerceRuntime(
  container: MedusaContainer,
  input: { region_id: string; company_id: string },
) {
  assertDemoCommerceSeedAllowed(process.env)
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const { data: products } = await query.graph({
    entity: "product", fields: ["id", "metadata"], filters: { handle: "essential-tee" },
  })
  if (products.length !== 1 || products[0].metadata?.manta_seed !== catalog.version)
    throw new Error("Canonical demo product ownership collision or missing catalog; run the catalog seed first")
  const company = await container.resolve<{
    retrieveCompany(id: string): Promise<SeedRow>
  }>("b2b_core").retrieveCompany(input.company_id)
  if (company.metadata?.starter_fixture !== FIXTURE_OWNER)
    throw new Error("Demo commerce Company ownership collision")
  const { data: regions } = await query.graph({
    entity: "region", fields: ["id", "currency_code", "payment_providers.id"], filters: { id: input.region_id },
  })
  if (regions.length !== 1 || regions[0].currency_code !== "eur")
    throw new Error("Demo commerce requires its existing EUR region")
  const readRegionProviders = async () => {
    const { data } = await query.graph({ entity: "region", fields: ["id", "payment_providers.id"], filters: { id: input.region_id } })
    if (data.length !== 1) throw new Error("Demo region disappeared during seed")
    return (data[0].payment_providers || []).map((provider) => provider!.id!).filter(Boolean)
  }
  const available = {
    bank: container.hasRegistration("bank_transfer"),
    purchaseRules: container.hasRegistration("purchase_rules"),
    companyCredit: container.hasRegistration("companyCredit"),
  }
  if (available.bank) {
    const providers = await container.resolve(Modules.PAYMENT).listPaymentProviders({}, { take: null })
    if (!providers.some((provider) => provider.id === "pp_bank-transfer_bank" && provider.is_enabled))
      throw new Error("Demo Bank module requires the enabled native pp_bank-transfer_bank provider")
  }
  const adapter: DemoCommerceAdapter = {
    available,
    findBankSettings: () => container.resolve<BankService>("bank_transfer").listBankTransferSettings({ scope: "shop" }, { take: 2 }),
    createBankSettings: (data) => container.resolve<BankService>("bank_transfer").createBankTransferSettings(data),
    regionProviderIds: readRegionProviders,
    linkBankProvider: async () => {
      const existing = await readRegionProviders()
      await updateRegionsWorkflow(container).run({ input: {
        selector: { id: input.region_id },
        update: { payment_providers: [...new Set([...existing, "pp_system_default", "pp_bank-transfer_bank"])] },
      } })
    },
    findRuleVersions: (rule_key, request_key) => container.resolve<RulesService>("purchase_rules").listPurchaseRuleVersions({ $or: [{ rule_key }, { request_key }] }, { take: null, order: { version: "ASC" } }),
    createRule: (data) => {
      // Deliberately synthetic audit actor, never a claimed authenticated merchant.
      // This privileged seed is not exposed as an HTTP policy setter.
      const audit = { actor_id: "manta_demo_commerce_v1", actor_type: "user" as const }
      const fingerprint = createHash("sha256").update(JSON.stringify({ owner: DEMO_COMMERCE_OWNER, ...data, ...audit })).digest("hex")
      return container.resolve<RulesService>("purchase_rules").createPurchaseRuleVersions({ ...data, ...audit, fingerprint })
    },
    findCreditAccounts: (company_id) => container.resolve<CreditService>("companyCredit").listCompanyCreditAccounts({ company_id, currency_code: "eur" }, { take: 2 }),
    openCreditAccount: async (data: CreditInput) => {
      const { openCompanyCreditAccountWorkflow } = require("@mantajs/company-credit/workflows")
      const { result } = await openCompanyCreditAccountWorkflow(container).run({ input: data })
      return result as SeedRow
    },
  }
  return container.resolve(Modules.LOCKING).execute(DEMO_COMMERCE_OWNER, () =>
    seedDemoCommerce(adapter, { ...input, product_id: products[0].id }),
  )
}
