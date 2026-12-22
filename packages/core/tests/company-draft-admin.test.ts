// Company drafts of the B2B space: the create payload, the transaction
// contact and the Company address picked by default.

import assert from "node:assert/strict"
import test from "node:test"

import {
  B2B_DRAFT_ORDERS_PATH,
  companyAddressesPath,
  companyAddressLabel,
  companyBuyerOption,
  companyBuyersPath,
  companyDraftCreateInput,
  defaultCompanyAddressId,
  transactionContact,
} from "../src/admin/commerce/company-draft"

const values = {
  company_id: "comp_1",
  customer_id: "",
  email: "  buyer@acme.test ",
  shipping_address_id: "caddr_2",
  region_id: "reg_1",
  sales_channel_id: "sc_1",
}

test("drafts are created on the B2B Company routes", () => {
  assert.equal(B2B_DRAFT_ORDERS_PATH, "/admin/b2b/draft-orders")
  assert.equal(companyBuyersPath("comp 1"), "/admin/b2b/companies/comp%201/buyers")
  assert.equal(companyAddressesPath("comp_1"), "/admin/b2b/companies/comp_1/addresses")
})

test("an email-only contact cannot construct a public Company draft create request", () => {
  assert.throws(() => companyDraftCreateInput(values), /Choose a Buyer/)
  assert.throws(() => companyDraftCreateInput({ ...values, customer_id: "   " }), /Choose a Buyer/)
})

test("a required Buyer is sent with the independently editable transaction contact", () => {
  const input = companyDraftCreateInput({ ...values, customer_id: "cus_1" })
  assert.equal(input.customer_id, "cus_1")
  assert.equal(input.email, "buyer@acme.test")
  assert.deepEqual(Object.keys(input).sort(), [
    "company_id",
    "customer_id",
    "email",
    "region_id",
    "sales_channel_id",
    "shipping_address_id",
  ])
})

test("the contact is the transaction email, with no fallback", () => {
  assert.equal(transactionContact({ email: " buyer@acme.test " }), "buyer@acme.test")
  assert.equal(transactionContact({ email: "" }), undefined)
  assert.equal(transactionContact({ email: "   " }), undefined)
  assert.equal(transactionContact({ email: null }), undefined)
  // Neither the customer record nor the Company stands in for it.
  const row = { email: "", customer: { email: "c@acme.test" }, company: { name: "Acme" } }
  assert.equal(transactionContact(row), undefined)
})

test("the default address is default shipping, else shipping, else billing", () => {
  const billing = { id: "b", kind: "billing" as const }
  const shipping = { id: "s", kind: "shipping" as const }
  const preferred = { id: "d", kind: "shipping" as const, is_default_shipping: true }
  assert.equal(defaultCompanyAddressId([billing, shipping, preferred]), "d")
  assert.equal(defaultCompanyAddressId([billing, shipping]), "s")
  assert.equal(defaultCompanyAddressId([billing]), "b")
  assert.equal(defaultCompanyAddressId([]), undefined)
})

test("Company addresses read as one line", () => {
  assert.equal(
    companyAddressLabel({
      id: "a",
      kind: "shipping",
      label: "Depot",
      address_1: "1 rue A",
      address_2: "Bat B",
      postal_code: "75001",
      city: "Paris",
      country_code: "fr",
    }),
    "Depot, 1 rue A Bat B, 75001 Paris, FR"
  )
  assert.equal(companyAddressLabel({ id: "a", kind: "billing", city: "Lyon" }), "Lyon")
})

test("buyer options carry the name, the email and the customer id", () => {
  const full = { customer_id: "cus_1", customer: { first_name: "Ada", last_name: "L", email: "ada@acme.test" } }
  assert.deepEqual(companyBuyerOption(full), { value: "cus_1", label: "Ada L (ada@acme.test)", email: "ada@acme.test" })
  assert.equal(companyBuyerOption({ customer_id: "cus_2", customer: { first_name: "Bo" } }).label, "Bo")
  assert.equal(companyBuyerOption({ customer_id: "cus_3", customer: { email: "c@acme.test" } }).label, "c@acme.test")
  assert.deepEqual(companyBuyerOption({ customer_id: "cus_4" }), { value: "cus_4", label: "cus_4", email: "" })
})

test("the buyer can choose delivery at checkout without sending a made-up address ID", () => {
  const request = companyDraftCreateInput({ ...values, customer_id: "cus_1", shipping_address_id: "__checkout__" })
  assert.equal(request.shipping_address_id, null)
})
