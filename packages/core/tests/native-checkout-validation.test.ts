import assert from "node:assert/strict";
import test from "node:test";
import { validateNativeCheckoutPurchase } from "../src/lib/extension-runtime";
test("native B2B completion runs purchase validators with authoritative binding", async () => {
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
    /minimum_not_met/,
  );
  assert.equal(seen.length, 1);
  assert.equal(seen[0].company_id, "company_a");
  assert.equal(seen[0].customer_id, null);
  assert.deepEqual(seen[0].actor, { type: "system", id: null, unknown: true });
  assert.equal(seen[0].operation, "cart.complete");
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
  await validateNativeCheckoutPurchase(scope, {
    id: "cart_a",
    customer_id: "B",
    items: [],
    additional_data: { checked_actor: { customer_id: "A" } },
    metadata: { checkout_actor: "A", b2b_context: { customer_id: "A" } },
  });
  assert.deepEqual(seen[0].actor, { type: "system", id: null, unknown: true });
  assert.equal(seen[0].customer_id, null);
});
