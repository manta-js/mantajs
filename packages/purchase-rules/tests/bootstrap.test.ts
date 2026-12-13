import { withCheckoutActor } from "@mantajs/core/lib/checkout-actor";
import register from "../src/loaders/purchase-rules";
import test from "node:test";
import assert from "node:assert/strict";
import { resolve } from "node:path";
import { container } from "@medusajs/framework";
import { asValue } from "@medusajs/framework/awilix";
import { WorkflowLoader } from "@medusajs/framework/workflows";
import { B2BExtensionRegistry } from "@mantajs/core/extensions";
import {
  validatePurchase,
  validateNativeCheckoutPurchase,
} from "@mantajs/core/lib/extension-runtime";

test("native plugin workflow discovery activates Purchase Rules before any API read", async () => {
  const extensions = new B2BExtensionRegistry();
  const company = { id: "company_a", currency_code: "eur", status: "active" };
  const cart = {
    items: [],
    id: "cart_a",
    currency_code: "eur",
    item_total: "160",
    item_tax_total: "0",
  };
  container.register({
    logger: asValue({ info() {}, debug() {} }),
    b2b_core: asValue({
      extensions,
      getCompanyGroupIds: async () => [],
      listCartContexts: async () => [
        { company_id: company.id, customer_id: "buyer_a" },
      ],
      retrieveCompany: async () => company,
      listBuyers: async () => [{ id: "membership", company_id: company.id, customer_id: "buyer_a", active: true, role: "admin" }],
    }),
    customer: asValue({ retrieveCustomer: async () => ({ id: "buyer_a" }) }),
    purchase_rules: asValue({
      listPurchaseRuleVersions: async () => [],
      listCurrentRules: async () => [],
      listPurchaseRulesSettings: async () => [],
      listPurchaseMinimumVersions: async ({ policy_key }: any) =>
        policy_key === "shop:default:eur"
          ? [{ amount: "999999.001", version: 1 }]
          : [],
    }),
    query: asValue({ graph: async () => ({ data: [cart] }) }),
  });
  const loader = new WorkflowLoader(
    resolve(__dirname, "../src/workflows"),
    container,
  );
  await loader.load();
  assert.deepEqual(
    extensions.list().map(({ id }) => id),
    ["purchase-rules.minimum"],
  );
  await loader.load();
  assert.equal(extensions.list().length, 1);
  // The Company parent and direct native checkout use the same installed registry.
  await assert.rejects(
    () =>
      validatePurchase(container, {
        items: [],
        actor: { type: "customer", id: "buyer_a" },
        operation: "cart.complete",
        commerce_type: "b2b",
        cart_id: cart.id,
        company_id: company.id,
      } as any),
    /Minimum merchandise amount is 999999.001/,
  );
  await assert.rejects(
    () => withCheckoutActor({ company_id: company.id, customer_id: "buyer_a", cart_id: cart.id }, container, () => validateNativeCheckoutPurchase(container, cart)),
    /Minimum merchandise amount is 999999.001/,
  );
  for (const [operation, commerce_type] of [
    ["cart.complete", "b2c"],
    ["draft.create", "b2b"],
    ["order.create", "b2b"],
  ]) {
    await validatePurchase(container, {
      operation,
      commerce_type,
      actor: { type: "user", id: "merchant" },
      company_id: company.id,
      items: [],
    } as any);
  }
});

// The function called at workflow import must throw synchronously, not leave an
// unhandled rejected Promise while Medusa continues to serve requests.
test("bootstrap fails synchronously when prerequisites cannot resolve", async () => {
  assert.throws(
    () =>
      register({
        container: {
          resolve() {
            throw new Error("module unavailable");
          },
        },
      } as any),
    /module unavailable/,
  );
  assert.throws(
    () =>
      register({
        container: {
          resolve() {
            return {};
          },
        },
      } as any),
    /extension registry/,
  );
});
