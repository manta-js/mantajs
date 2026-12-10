import assert from "node:assert/strict"
import test from "node:test"
import { starterCapabilities } from "../src/lib/starter-capabilities.ts"

const reader = (features, settings = {}) => ({
  features: () => features,
  settings: async () => ({ customer_initiated: true, merchant_initiated: true, ...settings }),
})

test("Core alone exposes no commercial facade even when initiation settings are true", async () => {
  const capabilities = await starterCapabilities({}, "mixed", reader({ customer: false, merchant: false }))
  assert.deepEqual(capabilities, {
    version: 1,
    mode: "mixed",
    core: true,
    quotation: { installed: false, read: false, canInitiate: false },
    salesProposals: { installed: false, read: false, canInitiate: false },
  })
})

test("an installed facade retains history while new initiation is disabled", async () => {
  const capabilities = await starterCapabilities({}, "b2b_only", reader(
    { customer: true, merchant: true },
    { customer_initiated: false, merchant_initiated: false }
  ))
  assert.deepEqual(capabilities.quotation, { installed: true, read: true, canInitiate: false })
  assert.deepEqual(capabilities.salesProposals, { installed: true, read: true, canInitiate: false })
  assert.equal(capabilities.mode, "b2b_only")
})

test("Quotation and Sales Proposals have independent effective capabilities", async () => {
  for (const [customer, merchant] of [[true, false], [false, true], [true, true]]) {
    const capabilities = await starterCapabilities({}, "mixed", reader({ customer, merchant }))
    assert.equal(capabilities.quotation.canInitiate, customer)
    assert.equal(capabilities.salesProposals.canInitiate, merchant)
  }
})

test("runtime failures are not misreported as absent plugins", async () => {
  await assert.rejects(starterCapabilities({}, "mixed", {
    features: () => { throw new Error("engine unavailable") },
    settings: async () => ({ customer_initiated: true, merchant_initiated: true }),
  }), /engine unavailable/)
  await assert.rejects(starterCapabilities({}, "mixed", {
    features: () => ({ customer: true, merchant: true }),
    settings: async () => { throw new Error("database unavailable") },
  }), /database unavailable/)
})

test("invalid capability values fail closed instead of coercing environment strings", async () => {
  await assert.rejects(starterCapabilities({}, "mixed", reader({ customer: "false", merchant: false })), /capabilit/i)
  await assert.rejects(starterCapabilities({}, "mixed", reader({ customer: true, merchant: false }, { customer_initiated: "false" })), /capabilit/i)
})
