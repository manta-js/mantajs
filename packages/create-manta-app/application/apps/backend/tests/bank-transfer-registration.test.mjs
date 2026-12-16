import assert from "node:assert/strict"
import test from "node:test"
import { registerBankTransferAccess } from "../src/lib/bank-transfer-registration.ts"
const path = "/store/bank-transfers/carts/cart_1/payment-session"
function fixture(keys = ["b2b_core", "bank_transfer"]) {
  const values = new Map(keys.map(key => [key, {}]))
  let loads = 0
  const scope = { hasRegistration: (key) => values.has(key), register: (key, value) => { values.set(key, value) } }
  const adapter = { assertResourceAccess: async () => {}, paymentProviderData: {prepareProviderData:async()=>undefined} }
  const dependencies = { create: (seen) => { assert.equal(seen, scope); loads++; return adapter }, value: (value) => value }
  return { scope, dependencies, values, adapter, loads: () => loads }
}
test("Company Bank session and later checkout each receive their own adapter", () => {
  for (const route of [path, "/store/b2b/companies/co_1/carts/cart_1/complete", "/store/b2b/companies/co_1/carts/cart_1/payment-sessions", "/store/b2b/companies/co_1/carts/cart_1/payment-sessions/?fields=id"]) {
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
  for (const [method, route] of [["POST", "/store/bank-transfers-foreign"], ["POST", "/store/bank-transfers%2fcarts/cart_1"], ["DELETE", path], ["GET", "/store/b2b/companies/co_1/carts/cart_1/complete"], ["POST", "/store/carts/cart_1/complete"], ["GET", "/store/b2b/companies/co_1/carts/cart_1/payment-sessions"], ["DELETE", "/store/b2b/companies/co_1/carts/cart_1/payment-sessions"], ["POST", "/store/b2b/companies/co_1/carts/cart_1/payment-sessions/extra"], ["POST", "/store/b2b/companies/co_1/carts/cart_1/payment-sessions%2f"], ["POST", "/store/b2b/companies/co_1/carts/cart_1/payment-sessions-foreign"]]) {
    const f = fixture(); registerBankTransferAccess(f.scope, method, route, f.dependencies); assert.equal(f.loads(), 0)
  }
})
test("Bank history and proof keep current resource authorization after provider disabled", () => {
  const f = fixture(); registerBankTransferAccess(f.scope, "GET", "/store/bank-transfers/orders/order_1/proof/proof_1/download?download=1", f.dependencies)
  assert.equal(f.loads(), 1)
})
test("merchant tracking GET/HEAD registers the host adapter in the current request scope", () => {
  for (const method of ["GET", "HEAD", "POST"]) for (const route of ["/admin/b2b/bank-transfers", "/admin/b2b/bank-transfers/orders/order_1/review", "/admin/bank-transfers?context=company", "/admin/bank-transfers/orders/order_1", "/admin/bank-transfers/orders/order_1/proof/proof_1/download"]) {
    const f=fixture();registerBankTransferAccess(f.scope,method,route,f.dependencies);assert.equal(f.values.get("bankTransferAccess"),f.adapter);assert.equal(f.loads(),1)
  }
  for (const [method,route] of [["GET","/admin/bank-transfers-foreign"],["GET","/admin/bank-transfers%2forders/order_1"]]) {
    const f=fixture();registerBankTransferAccess(f.scope,method,route,f.dependencies);assert.equal(f.loads(),0)
  }
})

test("Company route registers provider-data in its current scope, including an existing access adapter",()=>{
 for(const existing of [false,true]){const f=fixture();if(existing)f.values.set("bankTransferAccess",{});registerBankTransferAccess(f.scope,"POST","/store/b2b/companies/co_1/carts/cart_1/payment-sessions",f.dependencies);assert.equal(f.values.get("b2bPaymentProviderData"),f.adapter.paymentProviderData);registerBankTransferAccess(f.scope,"POST","/store/b2b/companies/co_1/carts/cart_1/payment-sessions",f.dependencies);assert.equal(f.loads(),1);}
});
test("ordinary history and standalone absence never install the Company provider-data adapter",()=>{
 for(const keys of [[],["bank_transfer"],["b2b_core"]]){const f=fixture(keys);registerBankTransferAccess(f.scope,"POST","/store/b2b/companies/co_1/carts/cart_1/payment-sessions",f.dependencies);assert.equal(f.values.has("b2bPaymentProviderData"),false);}
 const f=fixture();registerBankTransferAccess(f.scope,"GET","/admin/bank-transfers",f.dependencies);assert.equal(f.values.has("b2bPaymentProviderData"),false);
});
