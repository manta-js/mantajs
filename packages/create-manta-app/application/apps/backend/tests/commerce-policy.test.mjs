import assert from "node:assert/strict"
import test from "node:test"
import {
  getCommerceMode,
  storeAccess,
  identityCustomer,
} from "../src/lib/commerce-policy.ts"

test("mixed preserves native personal commerce", () => {
  for (const path of [
    "/store/products",
    "/store/carts/cart_1/complete",
    "/store/search",
    "/store/orders/order_1",
  ]) {
    assert.equal(storeAccess("mixed", "POST", path).allowed, true)
  }
})

test("private B2B blocks native commerce regardless of identity", () => {
  for (const path of [
    "/store/products",
    "/store/product-variants/variant_1",
    "/store/carts",
    "/store/carts/cart_1/complete",
    "/store/orders/order_1",
    "/store/collections",
    "/store/categories",
    "/store/search",
    "/store/products/export",
    "/store/payment-collections",
    "/store/shipping-options",
    "/store/customers/me/addresses",
  ]) {
    for (const method of ["GET", "POST", "DELETE", "HEAD"]) {
      assert.equal(
        storeAccess("b2b_only", method, path).allowed,
        false,
        `${method} ${path}`
      )
    }
  }
})

test("private B2B permits Company resources, identity and region metadata", () => {
  for (const [method, path] of [
    ["GET", "/store/b2b/me/companies"],
    ["GET", "/store/b2b/companies/comp_1/products"],
    ["POST", "/store/b2b/companies/comp_1/carts/cart_1/complete"],
    ["GET", "/store/customers/me"],
    ["GET", "/store/regions"],
    ["GET", "/store/locales"],
    ["POST", "/store/customers"],
    ["GET", "/store/b2b/starter-capabilities"],
  ]) {
    assert.equal(
      storeAccess("b2b_only", method, path).allowed,
      true,
      `${method} ${path}`
    )
  }
  assert.equal(
    storeAccess("b2b_only", "POST", "/store/b2b/me/companies").allowed,
    true
  )
  assert.equal(storeAccess("b2b_only", "POST", "/store/regions").allowed, false)
})

test("the public capability endpoint opens no other starter or commerce operation", () => {
  for (const [method, path] of [
    ["POST", "/store/b2b/starter-capabilities"],
    ["DELETE", "/store/b2b/starter-capabilities"],
    ["GET", "/store/b2b/starter-capabilities/companies"],
    ["GET", "/store/starter/products"],
    ["GET", "/store/b2b/starter-capabilities%2f../products"],
  ]) assert.equal(storeAccess("b2b_only", method, path).allowed, false, `${method} ${path}`)
})

test("path aliases and malformed encodings cannot open the native API", () => {
  for (const path of [
    "/store/b2bevil/products",
    "/store/b2b/../products",
    "/store/b2b/%2e%2e/products",
    "/store/b2b%2f../products",
    "/store/b2b%5c../products",
    "/store//products",
    "/store/b2b/%zz",
    "/store/b2b/%252e%252e/products",
  ]) {
    assert.equal(storeAccess("b2b_only", "GET", path).allowed, false, path)
  }
})

test("identity endpoints cannot expand personal commerce", () => {
  assert.equal(
    storeAccess("b2b_only", "GET", "/store/customers/me", "id,email,first_name")
      .allowed,
    true
  )
  for (const fields of [
    "*orders",
    "id,*addresses",
    "orders.items.product",
    "*",
    ["id", "*orders"],
  ]) {
    assert.equal(
      storeAccess("b2b_only", "GET", "/store/customers/me", fields).allowed,
      false
    )
  }
  assert.deepEqual(
    identityCustomer({
      id: "cus_1",
      email: "alex@example.test",
      orders: [{ id: "order_1" }],
      addresses: [{ id: "addr_1" }],
      metadata: { private: true },
    }),
    { id: "cus_1", email: "alex@example.test" }
  )
})

test("unknown mode fails closed at startup", () => {
  assert.equal(getCommerceMode(undefined, "b2b_only"), "b2b_only")
  assert.equal(getCommerceMode("mixed", "b2b_only"), "mixed")
  assert.throws(() => getCommerceMode("b2b-only"), /COMMERCE_MODE/)
})


test("legacy company bootstrap delegates GET and POST to Core admission without opening other verbs", () => {
  for (const path of ["/store/b2b/me/companies", "/store/b2b/me/companies/", "/store/b2b/me/companies?limit=20"]) {
    for (const method of ["GET", "POST"]) assert.equal(storeAccess("b2b_only", method, path).allowed, true, `${method} ${path}`)
    for (const method of ["PUT", "PATCH", "DELETE", "HEAD"]) assert.equal(storeAccess("b2b_only", method, path).allowed, false, `${method} ${path}`)
  }
  for (const path of ["/store/products", "/store/carts", "/store/carts/cart_1/complete", "/store/orders/order_1"]) assert.equal(storeAccess("b2b_only", "POST", path).allowed, false, path)
})


test("B2B Bank path exemptions remain exact and leave ownership to Bank controllers",()=>{
 for(const [method,path]of [["GET","/store/payment-providers"],["GET","/store/bank-transfer-settings"],["GET","/store/bank-transfers/carts/cart_a"],["GET","/store/bank-transfers/orders/order_a"],["POST","/store/bank-transfers/carts/cart_a/proof"],["GET","/store/bank-transfers/orders/order_a/proof/proof_a/download"],["POST","/store/bank-transfers/carts/cart_a/payment-session"]])assert.equal(storeAccess("b2b_only",method,path).allowed,true,`${method} ${path}`)
 for(const [method,path]of [["POST","/store/payment-providers"],["GET","/store/bank-transfer-settings/extra"],["POST","/store/bank-transfers/orders/order_a/payment-session"],["GET","/store/bank-transfers/orders"],["GET","/store/bank-transfers/orders/order_a/proof/proof_a/download/extra"],["GET","/store/bank-transfers/carts/cart_a%2f../order_a"]])assert.equal(storeAccess("b2b_only",method,path).allowed,false,`${method} ${path}`)
})

test("private B2B permits anonymous Lists discovery flags but no private list resource or mutation", () => {
  for (const path of ["/store/lists-settings", "/store/lists-settings?locale=fr"]) {
    assert.deepEqual(storeAccess("b2b_only", "GET", path), {allowed:true, identityOnly:false});
    for (const method of ["POST", "PUT", "PATCH", "DELETE", "HEAD"]) {
      assert.equal(storeAccess("b2b_only", method, path).allowed, false, `${method} ${path}`);
    }
  }
  for (const path of [
    "/store/lists-settings/private", "/store/lists-settings-other",
    "/store/lists-settings%2f", "/store/lists-settings%5cprivate",
    "/store/%6cists-settings", "/store/lists-settings/", "/store//lists-settings",
    "/store/lists-settings/../lists", "/store/lists-settings/%2e%2e/lists",
    "/store/lists", "/store/lists/list_private", "/store/list-templates",
  ]) {
    for (const method of ["GET", "POST", "DELETE"]) {
      assert.equal(storeAccess("b2b_only", method, path).allowed, false, `${method} ${path}`);
    }
  }
});
