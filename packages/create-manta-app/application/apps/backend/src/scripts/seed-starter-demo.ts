import { randomBytes } from "node:crypto"
import { seedDemoCommerceRuntime } from "../lib/demo-commerce-seed-runtime"
import { seedDemoPricesRuntime } from "../lib/demo-price-seed-runtime"
import { mkdir, readFile, rename, writeFile } from "node:fs/promises"
import path from "node:path"
import type {
  ExecArgs,
  IAuthModuleService,
  ICustomerModuleService,
} from "@medusajs/framework/types"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import { createCustomersWorkflow } from "@medusajs/medusa/core-flows"
import { getCommerceMode } from "../lib/commerce-policy"
import { STARTER_DEFAULT_MODE } from "../lib/commerce-mode"
import { initializeStarterCommerceMode } from "../lib/initialize-commerce-mode"
import { demoPeople, FIXTURE_OWNER, seedStarterData } from "../lib/starter-seed"
import type {
  CompanyFixture,
  FixtureRecord,
  StarterSeedAdapter,
} from "../lib/starter-seed"

type CompanySeedService = {
  listCompanies(
    filter: { slug: string },
    config: { take: number }
  ): Promise<CompanyFixture[]>
  listBuyers(
    filter: { company_id: string; customer_id: string },
    config: { take: number }
  ): Promise<{ id: string; active: boolean }[]>
  listCompanyAddresses(
    filter: { company_id: string; kind: string; label: string },
    config: { take: number }
  ): Promise<FixtureRecord[]>
  saveCompanyStoreAddress(
    companyId: string,
    data: Record<string, unknown>
  ): Promise<unknown>
  revokeBuyer(
    companyId: string,
    customerId: string,
    audit: Record<string, unknown>
  ): Promise<void>
}
type Credential = { email: string; password?: string; available?: boolean }

async function writePrivateJson(file: string, value: unknown) {
  const temporary = `${file}.${randomBytes(8).toString("hex")}.tmp`
  await writeFile(temporary, JSON.stringify(value, null, 2) + "\n", {
    mode: 0o600,
    flag: "wx",
  })
  await rename(temporary, file)
}

export default async function seedStarterDemo({ container }: ExecArgs) {
  if (process.env.STARTER_DEMO_SEED !== "1")
    throw new Error(
      "Set STARTER_DEMO_SEED=1 to create synthetic starter fixtures"
    )
  if (process.env.NODE_ENV === "production")
    throw new Error("Starter demo fixtures must not be seeded in production")
  const { grantCompanyBuyerWorkflow } = require("@mantajs/core/workflows")
  const { registerCompanyWorkflow } = require("@mantajs/core/workflows/company-registration")
  const { writeCommerceMode } = require("@mantajs/core/lib/commerce-settings")
  const commerceMode = getCommerceMode(process.env.COMMERCE_MODE, STARTER_DEFAULT_MODE)
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const auth = container.resolve<IAuthModuleService>(Modules.AUTH)
  const customers = container.resolve<ICustomerModuleService>(Modules.CUSTOMER)
  const b2b = container.resolve<CompanySeedService & import("../lib/initialize-commerce-mode").CommerceStore>("b2b_core")
  const stateDir = path.resolve(process.cwd(), ".starter")
  await mkdir(stateDir, { recursive: true, mode: 0o700 })
  const credentialFile = path.join(stateDir, "demo-credentials.json")
  let existing: { accounts: Credential[] } = { accounts: [] }
  try {
    existing = JSON.parse(await readFile(credentialFile, "utf8"))
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error
  }
  const passwords = Object.fromEntries(
    demoPeople.map((person) => [
      person.email,
      existing.accounts.find((item) => item.email === person.email)?.password ||
        `${randomBytes(24).toString("base64url")}aA!1`,
    ])
  )
  // Persist generated credentials before an identity write, so an interrupted
  // seed can resume without resetting an existing account's password.
  await writePrivateJson(credentialFile, {
    accounts: demoPeople.map((person) => ({
      email: person.email,
      password: passwords[person.email],
    })),
  })

  const adapter: StarterSeedAdapter = {
    findCustomers: (email) => customers.listCustomers({ email }, { take: 2 }),
    createCustomer: async (data) => {
      const { result } = await createCustomersWorkflow(container).run({
        input: { customersData: [data] },
      })
      return result[0]
    },
    ensureCustomerIdentity: async (customer, password) => {
      const identities = await auth.listProviderIdentities(
        { entity_id: customer.email, provider: "emailpass" },
        { take: 2 }
      )
      if (identities.length > 1)
        throw new Error("Ambiguous synthetic customer identity")
      if (identities[0]) {
        const identityId = identities[0].auth_identity_id
        if (!identityId)
          throw new Error("Synthetic provider identity has no auth identity")
        const identity = await auth.retrieveAuthIdentity(identityId)
        if (identity.app_metadata?.customer_id !== customer.id)
          throw new Error(
            "Existing auth identity is not owned by this starter customer"
          )
        const check = await auth.authenticate("emailpass", {
          body: { email: customer.email, password },
        })
        return check.success ? "known" : "unavailable"
      }
      const result = await auth.register("emailpass", {
        body: { email: customer.email, password },
      })
      if (!result.success || !result.authIdentity)
        throw new Error("Cannot create synthetic customer identity")
      await auth.updateAuthIdentities({
        id: result.authIdentity.id,
        app_metadata: {
          ...result.authIdentity.app_metadata,
          customer_id: customer.id,
        },
      })
      return "created"
    },
    findCompanies: (slug) => b2b.listCompanies({ slug }, { take: 2 }),
    registerCompany: async (data) => {
      const { result } = await registerCompanyWorkflow(container).run({
        input: data,
      })
      return result as CompanyFixture
    },
    findBuyer: async (companyId, customerId) => {
      const rows = await b2b.listBuyers(
        { company_id: companyId, customer_id: customerId },
        { take: 2 }
      )
      if (rows.length > 1) throw new Error("Ambiguous fixture membership")
      return rows[0] || null
    },
    grantBuyer: async (companyId, customerId) => {
      await grantCompanyBuyerWorkflow(container).run({
        input: {
          company_id: companyId,
          customer_id: customerId,
          actor_type: "system",
          origin: "import",
        },
      })
    },
    revokeBuyer: (companyId, customerId) =>
      b2b.revokeBuyer(companyId, customerId, {
        actor: { type: "system" },
        origin: "import",
      }),
    findShippingAddress: async (companyId) => {
      const rows = await b2b.listCompanyAddresses(
        { company_id: companyId, kind: "shipping", label: "Starter delivery" },
        { take: 2 }
      )
      if (rows.length > 1) throw new Error("Ambiguous fixture shipping address")
      return rows[0] || null
    },
    createShippingAddress: async (companyId, data) => {
      await b2b.saveCompanyStoreAddress(companyId, {
        ...data,
        kind: "shipping",
        label: "Starter delivery",
        is_default_shipping: true,
        metadata: { starter_fixture: FIXTURE_OWNER },
      })
    },
    catalogContext: async () => {
      const { data: regions } = await query.graph({
        entity: "region",
        fields: ["id", "currency_code", "countries.iso_2"],
        filters: { currency_code: "eur" },
      })
      const region = regions.find((item) =>
        item.countries?.some((country: { iso_2?: string | null } | null | undefined) => country?.iso_2 === "fr")
      )
      const { data: channels } = await query.graph({
        entity: "sales_channel",
        fields: ["id", "name"],
        filters: { name: ["Manta Storefront", "Default Sales Channel"] },
      })
      const channel = channels[0]
      const { data: keys } = await query.graph({
        entity: "api_key",
        fields: ["id", "token", "revoked_at", "sales_channels.id"],
        filters: { type: "publishable", title: "Default Publishable API Key" },
      })
      const key = keys.find(
        (item) =>
          !item.revoked_at &&
          item.sales_channels?.some(
            (salesChannel: { id?: string | null } | null | undefined) => Boolean(salesChannel?.id && salesChannel.id === channel?.id)
          )
      )
      const { data: products } = await query.graph({
        entity: "product",
        fields: ["id", "handle"],
        filters: {
          handle: ["essential-tee", "studio-sweatshirt", "white-tee", "everyday-jogger"],
          status: "published",
        },
      })
      if (!region || !channel || !key?.token || products.length !== 4) {
        throw new Error(
          "Native Medusa starter data is incomplete. Run Medusa migrations before the B2B demo seed."
        )
      }
      return {
        region_id: region.id,
        sales_channel_id: channel.id,
        publishable_key: key.token,
        products: products.map((item) => item.id),
      }
    },
  }
  const manifest = await seedStarterData(adapter, passwords)
  const demoCommerce = await seedDemoCommerceRuntime(container, {
    region_id: manifest.region_id,
    company_id: manifest.companies.find((company) => company.key === "atelier")!.id,
  })
  const demoPricing = await seedDemoPricesRuntime(container, manifest.companies)
  await writePrivateJson(path.join(stateDir, "demo-pricing-manifest.json"), demoPricing)
  await writePrivateJson(path.join(stateDir, "demo-commerce-manifest.json"), demoCommerce)
  const presentation = await initializeStarterCommerceMode(b2b, commerceMode, writeCommerceMode)
  if (presentation.diverged)
    logger.warn(`Existing Admin commerce mode ${presentation.mode} was preserved; this starter uses ${presentation.requestedMode}. Review Settings → Commerce explicitly if a change is intended.`)
  else if (presentation.initialized)
    logger.info(`Admin commerce mode initialized to ${presentation.mode} for this new demo installation.`)
  await writePrivateJson(path.join(stateDir, "demo-manifest.json"), { ...manifest, demo_commerce: demoCommerce, demo_pricing: demoPricing })
  await writePrivateJson(credentialFile, {
    accounts: manifest.accounts.map((account) => ({
      key: account.key,
      email: account.email,
      available: account.credential_status !== "unavailable",
      ...(account.credential_status !== "unavailable"
        ? { password: passwords[account.email] }
        : {}),
    })),
  })
  logger.info(
    "Starter demo fixtures are ready. Local resource manifest and login credentials are in .starter/ (not committed)."
  )
}
