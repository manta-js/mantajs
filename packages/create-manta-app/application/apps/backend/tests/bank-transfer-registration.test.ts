import assert from "node:assert/strict"
import test from "node:test"
import { registerBankTransferAccess } from "../src/lib/bank-transfer-registration.ts"
const path = "/store/bank-transfers/carts/cart_1/payment-session"
function fixture(keys = ["b2b_core", "bank_transfer"]) {
  const values = new Map<string, unknown>(keys.map(key => [key, {}]))
  let loads = 0
  const scope = { hasRegistration: (key: string) => values.has(key), register: (key: string, value: unknown) => { values.set(key, value) } }
  const adapter = { assertResourceAccess: async () => {} }
  const dependencies = { create: (seen: unknown) => { assert.equal(seen, scope); loads++; return adapter }, value: (value: unknown) => value }
  return { scope, dependencies, values, adapter, loads: () => loads }
}
test("Company Bank session and later checkout each receive their own adapter", () => {
  for (const route of [path, "/store/b2b/companies/co_1/carts/cart_1/complete"]) {
    const f = fixture(); registerBankTransferAccess(f.scope, "POST", route, f.dependencies)
    assert.equal(f.values.get("bankTransferAccess"), f.adapter); assert.equal(f.loads(), 1)
    registerBankTransferAccess(f.scope, "POST", route, f.dependencies); assert.equal(f.loads(), 1)
  }
})
test("absent Core or Bank never loads the optional host helper", () => {
  for (const keys of [[], ["b2b_core"], ["bank_transfer"]]) {
    const f = fixture(keys); registerBankTransferAccess(f.scope, "POST", path, f.dependencies)
    assert.equal(f.loads(), 0); assert.equal(f.values.has("bankTransferAccess"), false)
  }
})
test("unrelated namespaces, encoded aliases and methods cannot load the adapter", () => {
  for (const [method, route] of [["POST", "/store/bank-transfers-foreign"], ["POST", "/store/bank-transfers%2fcarts/cart_1"], ["DELETE", path], ["GET", "/store/b2b/companies/co_1/carts/cart_1/complete"], ["POST", "/store/carts/cart_1/complete"]]) {
    const f = fixture(); registerBankTransferAccess(f.scope, method, route, f.dependencies); assert.equal(f.loads(), 0)
  }
})
test("Bank history and proof keep current resource authorization after provider disabled", () => {
  const f = fixture(); registerBankTransferAccess(f.scope, "GET", "/store/bank-transfers/orders/order_1/proof/proof_1/download?download=1", f.dependencies)
  assert.equal(f.loads(), 1)
})
