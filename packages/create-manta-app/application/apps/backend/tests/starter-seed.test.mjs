import assert from "node:assert/strict"
import test from "node:test"
import {
  demoPeople,
  FIXTURE_OWNER,
  seedStarterData,
} from "../src/lib/starter-seed.ts"

function storage() {
  let sequence = 0
  const state = {
    customers: [],
    companies: [],
    buyers: [],
    addresses: [],
    registrations: 0,
    grants: 0,
    identities: new Map(),
  }
  const id = () => `fixture_${++sequence}`
  const adapter = {
    findCustomers: async (email) =>
      state.customers.filter((item) => item.email === email),
    createCustomer: async (data) => {
      const item = { ...data, id: id() }
      state.customers.push(item)
      return item
    },
    ensureCustomerIdentity: async (customer, password) => {
      if (state.identities.has(customer.id))
        return state.identities.get(customer.id) === password
          ? "known"
          : "unavailable"
      state.identities.set(customer.id, password)
      return "created"
    },
    findCompanies: async (slug) =>
      state.companies.filter((item) => item.slug === slug),
    registerCompany: async (data) => {
      const item = { ...data, id: id() }
      state.companies.push(item)
      state.buyers.push({
        id: id(),
        company_id: item.id,
        customer_id: data.customer_id,
        active: true,
      })
      state.registrations++
      return item
    },
    findBuyer: async (companyId, customerId) =>
      state.buyers.find(
        (item) =>
          item.company_id === companyId && item.customer_id === customerId
      ) || null,
    grantBuyer: async (companyId, customerId) => {
      let buyer = state.buyers.find(
        (item) =>
          item.company_id === companyId && item.customer_id === customerId
      )
      if (!buyer) {
        buyer = {
          id: id(),
          company_id: companyId,
          customer_id: customerId,
          active: false,
        }
        state.buyers.push(buyer)
      }
      buyer.active = true
      state.grants++
    },
    revokeBuyer: async (companyId, customerId) => {
      const buyer = await adapter.findBuyer(companyId, customerId)
      if (buyer) buyer.active = false
    },
    findShippingAddress: async (companyId) =>
      state.addresses.find((item) => item.company_id === companyId) || null,
    createShippingAddress: async (companyId, data) => {
      state.addresses.push({
        ...data,
        company_id: companyId,
        id: id(),
        metadata: { starter_fixture: FIXTURE_OWNER },
      })
    },
    catalogContext: async () => ({
      region_id: "reg_eur",
      sales_channel_id: "sc_default",
      publishable_key: "pk_fixture",
      products: ["t-shirt", "sweatshirt", "sweatpants", "shorts"],
    }),
  }
  return { adapter, state }
}
const passwords = Object.fromEntries(
  demoPeople.map((person) => [person.email, `${person.key}-fixture-credential`])
)

test("seed creates two companies and the intended active and denied identities", async () => {
  const { adapter, state } = storage()
  const manifest = await seedStarterData(adapter, passwords)
  assert.equal(state.customers.length, 4)
  assert.equal(state.companies.length, 2)
  assert.equal(state.addresses.length, 2)
  const alex = manifest.accounts.find((item) => item.key === "alex")
  const sam = manifest.accounts.find((item) => item.key === "sam")
  const revoked = manifest.accounts.find((item) => item.key === "revoked")
  assert.equal(
    state.buyers.filter((item) => item.customer_id === alex.id && item.active)
      .length,
    2
  )
  assert.equal(
    state.buyers.filter((item) => item.customer_id === sam.id && item.active)
      .length,
    1
  )
  assert.equal(
    state.buyers.filter(
      (item) => item.customer_id === revoked.id && item.active
    ).length,
    0
  )
  assert.equal(
    state.buyers.filter(
      (item) => item.customer_id === revoked.id && !item.active
    ).length,
    1
  )
  assert(!JSON.stringify(manifest).includes("fixture-credential"))
})

test("seed rerun preserves IDs, creates no duplicate resources and never regrants the revoked buyer", async () => {
  const { adapter, state } = storage()
  const first = await seedStarterData(adapter, passwords)
  const before = { registrations: state.registrations, grants: state.grants }
  const second = await seedStarterData(adapter, passwords)
  assert.deepEqual(first.companies, second.companies)
  assert.deepEqual(
    first.accounts.map((item) => item.id),
    second.accounts.map((item) => item.id)
  )
  assert.equal(state.customers.length, 4)
  assert.equal(state.addresses.length, 2)
  assert.deepEqual(
    { registrations: state.registrations, grants: state.grants },
    before
  )
})

test("seed refuses to adopt an existing customer with a fixture email", async () => {
  const { adapter, state } = storage()
  state.customers.push({
    id: "cus_unowned",
    email: demoPeople[0].email,
    metadata: { business: "existing" },
  })
  await assert.rejects(
    seedStarterData(adapter, passwords),
    /not owned by this starter/
  )
  assert.deepEqual(state.customers[0].metadata, { business: "existing" })
  assert.equal(state.companies.length, 0)
})

test("seed refuses an unowned company slug", async () => {
  const { adapter, state } = storage()
  state.companies.push({
    id: "company_existing",
    name: "Existing",
    slug: "manta-atelier-rivage",
    metadata: {},
  })
  await assert.rejects(
    seedStarterData(adapter, passwords),
    /not owned by this starter/
  )
  assert.equal(state.registrations, 0)
})

test("seed validates the native Medusa catalog before fixture mutations", async () => {
  const { adapter, state } = storage()
  adapter.catalogContext = async () => {
    throw new Error("Run Medusa migrations first")
  }
  await assert.rejects(seedStarterData(adapter, passwords), /migrations/)
  assert.equal(state.customers.length, 0)
})

test("owned demo fixtures use international English presentation and stable identities", async () => {
  const { adapter } = storage()
  const manifest = await seedStarterData(adapter, Object.fromEntries(demoPeople.map((p) => [p.email, "synthetic-password"])))
  assert.deepEqual(manifest.companies.map((c) => c.name), ["Northstar Sports", "Summit Outdoor"])
  assert.equal(demoPeople[0].first_name, "Alex")
  assert.equal(demoPeople[0].last_name, "Morgan")
  assert.equal(demoPeople[1].first_name, "Jordan")
  assert.equal(demoPeople[1].last_name, "Lee")
})
