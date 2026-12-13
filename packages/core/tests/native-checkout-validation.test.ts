import { B2BExtensionRegistry } from "../src/extensions/registry";
import assert from "node:assert/strict";
import test from "node:test";
import { validateNativeCheckoutPurchase } from "../src/lib/extension-runtime";
test("native B2B completion refuses an unverified actor before optional validators", async () => {
  const seen: any[] = [];
  const scope: any = {
    resolve: () => ({
      listCartContexts: async () => [
        { company_id: "company_a", customer_id: "customer_a" },
      ],
      extensions: {
        has: () => true,
        validatePurchase: async (input: any) => {
          seen.push(input);
          throw new Error("minimum_not_met");
        },
      },
    }),
  };
  await assert.rejects(
    () =>
      validateNativeCheckoutPurchase(scope, {
        id: "cart_a",
        currency_code: "eur",
        items: [],
        total: 1,
        metadata: { b2b_context: { company_id: "forged" } },
      }),
    /authenticated.*Buyer/,
  );
  assert.equal(seen.length, 0);
});
test("native personal completion keeps a null company scope", async () => {
  const seen: any[] = [];
  const scope: any = {
    resolve: () => ({
      listCartContexts: async () => [],
      extensions: {
        has: () => true,
        validatePurchase: async (input: any) => seen.push(input),
      },
    }),
  };
  await validateNativeCheckoutPurchase(scope, {
    id: "cart_personal",
    customer_id: "customer_p",
    items: [],
    total: 10,
  });
  assert.equal(seen.length, 1);
  assert.equal(seen[0].company_id, null);
  assert.equal(seen[0].commerce_type, "b2c");
});

test("forged native checkout actor fields cannot impersonate the historical buyer", async () => {
  const seen: any[] = [];
  const scope: any = {
    resolve: () => ({
      listCartContexts: async () => [
        { company_id: "company_a", customer_id: "B" },
      ],
      extensions: {
        has: () => true,
        validatePurchase: async (input: any) => seen.push(input),
      },
    }),
  };
  await assert.rejects(validateNativeCheckoutPurchase(scope, {
    id: "cart_a",
    customer_id: "B",
    items: [],
    additional_data: { checked_actor: { customer_id: "A" } },
    metadata: { checkout_actor: "A", b2b_context: { customer_id: "A" } },
  }), /authenticated.*Buyer/);
  assert.equal(seen.length, 0);
});

test("orphaned marked Company credit is refused even without any registered validators", async () => {
  const { checkoutCreditOwnerMetadata } = await import("../src/extensions/checkout-credit-owner.js");
  const { validateCheckoutPurchase } = await import("../src/lib/extension-runtime.js");
  const service = { listCartContexts: async () => [{ company_id: "company_a", customer_id: "buyer_a" }] };
  const scope: any = { resolve: () => service };
  const cart = { id: "orphan", items: [], total: 0, credit_lines: [{ amount: 200, metadata: checkoutCreditOwnerMetadata("test.ledger") }] };
  await assert.rejects(() => validateNativeCheckoutPurchase(scope, cart), /credit contributor/);
  await assert.rejects(() => validateCheckoutPurchase(scope, cart, { company_id: "company_a", customer_id: "buyer_a" }), /credit contributor/);
  // Personal carts keep their existing native semantics.
  const personal: any = { resolve: () => ({ listCartContexts: async () => [] }) };
  await assert.doesNotReject(() => validateNativeCheckoutPurchase(personal, cart));
  await assert.doesNotReject(() => validateCheckoutPurchase(personal, cart, null));
});

test("Core alone refuses an unattributed Company checkout instead of inheriting the cart creator's rights",async()=>{
 const core={extensions:new B2BExtensionRegistry(),listCartContexts:async()=>[{company_id:"company_a",customer_id:"historical_admin"}]};
 const scope:any={resolve:()=>core};
 await assert.rejects(validateNativeCheckoutPurchase(scope,{id:"shared_cart",customer_id:"historical_admin",items:[],total:1,currency_code:"eur"}),/authenticated.*Buyer/i);
});
