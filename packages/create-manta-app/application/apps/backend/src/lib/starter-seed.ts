export const FIXTURE_OWNER = "manta-starter-v1"

export const demoPeople = [
  {
    key: "alex",
    email: "camille@manta.example.test",
    first_name: "Camille",
    last_name: "Laurent",
  },
  {
    key: "sam",
    email: "other@manta.example.test",
    first_name: "Sam",
    last_name: "Rivage",
  },
  {
    key: "unassigned",
    email: "personal@manta.example.test",
    first_name: "Camille",
    last_name: "Sans entreprise",
  },
  {
    key: "revoked",
    email: "revoked@manta.example.test",
    first_name: "Robin",
    last_name: "Accès révoqué",
  },
] as const

export type FixtureRecord = {
  id: string
  metadata?: Record<string, unknown> | null
}
export type CustomerFixture = FixtureRecord & { email: string }
export type CompanyFixture = FixtureRecord & { name: string; slug: string }
export type DemoAddress = {
  first_name: string
  last_name: string
  company: string
  address_1: string
  city: string
  postal_code: string
  country_code: string
  phone: string
}
export type DemoCompanyInput = {
  name: string
  slug: string
  currency_code: string
  customer_id: string
  metadata: Record<string, unknown>
  billing_address: DemoAddress
}
export type StarterSeedAdapter = {
  findCustomers(email: string): Promise<CustomerFixture[]>
  createCustomer(data: {
    email: string
    first_name: string
    last_name: string
    has_account: true
    metadata: Record<string, unknown>
  }): Promise<CustomerFixture>
  ensureCustomerIdentity(
    customer: CustomerFixture,
    password: string
  ): Promise<"created" | "known" | "unavailable">
  findCompanies(slug: string): Promise<CompanyFixture[]>
  registerCompany(data: DemoCompanyInput): Promise<CompanyFixture>
  findBuyer(
    companyId: string,
    customerId: string
  ): Promise<{ id: string; active: boolean } | null>
  grantBuyer(companyId: string, customerId: string): Promise<void>
  revokeBuyer(companyId: string, customerId: string): Promise<void>
  findShippingAddress(companyId: string): Promise<FixtureRecord | null>
  createShippingAddress(companyId: string, data: DemoAddress): Promise<void>
  catalogContext(): Promise<{
    region_id: string
    sales_channel_id: string
    publishable_key: string
    products: string[]
  }>
}

const demoCompanies = [
  {
    key: "atelier",
    name: "Atelier Rivage",
    slug: "manta-atelier-rivage",
    city: "Paris",
    address_1: "12 rue des Lilas",
    postal_code: "75011",
  },
  {
    key: "studio",
    name: "Maison Serein",
    slug: "manta-maison-serein",
    city: "Lyon",
    address_1: "24 rue de la République",
    postal_code: "69002",
  },
] as const

function owned<T extends FixtureRecord>(rows: T[], identity: string): T | null {
  if (rows.length > 1) throw new Error(`Ambiguous starter fixture: ${identity}`)
  const record = rows[0] || null
  if (record && record.metadata?.starter_fixture !== FIXTURE_OWNER) {
    throw new Error(`Existing record is not owned by this starter: ${identity}`)
  }
  return record
}

export async function seedStarterData(
  adapter: StarterSeedAdapter,
  passwords: Record<string, string>
) {
  const catalog = await adapter.catalogContext()
  // Refuse fixture-name collisions before changing any existing application.
  const existingCustomers = new Map<string, CustomerFixture | null>()
  const existingCompanies = new Map<string, CompanyFixture | null>()
  for (const person of demoPeople) {
    if (!passwords[person.email])
      throw new Error(`A local demo credential is required for ${person.email}`)
    existingCustomers.set(
      person.key,
      owned(await adapter.findCustomers(person.email), person.email)
    )
  }
  for (const fixture of demoCompanies) {
    existingCompanies.set(
      fixture.key,
      owned(await adapter.findCompanies(fixture.slug), fixture.slug)
    )
  }
  const accounts = [] as {
    key: string
    id: string
    email: string
    credential_status: "created" | "known" | "unavailable"
  }[]
  for (const person of demoPeople) {
    const customer =
      existingCustomers.get(person.key) ||
      (await adapter.createCustomer({
        email: person.email,
        first_name: person.first_name,
        last_name: person.last_name,
        has_account: true,
        metadata: { starter_fixture: FIXTURE_OWNER },
      }))
    const credentialStatus = await adapter.ensureCustomerIdentity(
      customer,
      passwords[person.email]
    )
    accounts.push({
      key: person.key,
      id: customer.id,
      email: customer.email,
      credential_status: credentialStatus,
    })
  }
  const actor = accounts.find((person) => person.key === "alex")!
  const companies = [] as {
    key: string
    id: string
    name: string
    currency_code: string
  }[]
  for (const fixture of demoCompanies) {
    const address: DemoAddress = {
      first_name: "Camille",
      last_name: "Laurent",
      company: fixture.name,
      address_1: fixture.address_1,
      city: fixture.city,
      postal_code: fixture.postal_code,
      country_code: "fr",
      phone: "+33100000000",
    }
    const company =
      existingCompanies.get(fixture.key) ||
      (await adapter.registerCompany({
        name: fixture.name,
        slug: fixture.slug,
        currency_code: "eur",
        customer_id: actor.id,
        metadata: { starter_fixture: FIXTURE_OWNER },
        billing_address: address,
      }))
    const alexBuyer = await adapter.findBuyer(company.id, actor.id)
    if (!alexBuyer?.active) await adapter.grantBuyer(company.id, actor.id)
    const shipping = await adapter.findShippingAddress(company.id)
    if (shipping) owned([shipping], `${fixture.slug}/shipping`)
    else await adapter.createShippingAddress(company.id, address)
    companies.push({
      key: fixture.key,
      id: company.id,
      name: company.name,
      currency_code: "eur",
    })
  }
  const atelier = companies.find((company) => company.key === "atelier")!
  const sam = accounts.find((person) => person.key === "sam")!
  if (!(await adapter.findBuyer(atelier.id, sam.id))?.active)
    await adapter.grantBuyer(atelier.id, sam.id)
  const revoked = accounts.find((person) => person.key === "revoked")!
  // Create the revoked fixture once; subsequent seeds never regrant it.
  if (!(await adapter.findBuyer(atelier.id, revoked.id)))
    await adapter.grantBuyer(atelier.id, revoked.id)
  await adapter.revokeBuyer(atelier.id, revoked.id)
  return {
    schema_version: 1,
    fixture: FIXTURE_OWNER,
    ...catalog,
    accounts,
    companies,
  }
}
