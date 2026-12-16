import "reflect-metadata";
import assert from "node:assert/strict";
import test from "node:test";
import { B2BExtensionRegistry } from "../src/extensions/registry";
import { asValue } from "@medusajs/framework/awilix";
import { createMedusaContainer, Modules } from "@medusajs/framework/utils";
import { withCheckoutActor } from "../src/lib/checkout-actor";
import { completeCartWorkflow } from "@medusajs/medusa/core-flows";
import { completeCompanyCartWorkflow } from "../src/workflows/company-checkout";
import "../src/workflows/hooks/context";

const publicPayloads: unknown[] = [];
completeCompanyCartWorkflow.hooks.validateCompanyCheckout(
  async ({ purchase }) => {
    publicPayloads.push(purchase);
  },
);

test("real native and Company workflows replay the same Order without commercial revalidation or invented placement", async () => {
  const container = createMedusaContainer();
  const cart = {
    id: "cart_a",
    customer_id: "B",
    currency_code: "eur",
    completed_at: new Date(),
    items: [{ id: "item_a", quantity: 1 }],
    total: 10,
    payment_collection: {
      id: "paycol",
      payment_sessions: [{ id: "payses", status: "captured" }],
    },
  };
  const binding = { company_id: "company_a", customer_id: "B" };
  const lockOwners: string[] = [];
  const unexpected = () => {
    throw new Error("commercial validation must not run on replay");
  };
  container.register({
    b2b_core: asValue({
      listCheckoutAttempts: async () => [],
      retrieveCompany: async () => ({
        id: "company_a",
        status: "active",
        currency_code: "eur",
      }),
      listBuyers: async () => [
        { company_id: "company_a", customer_id: "A", active: true, role: "member" },
      ],
      listCartContexts: async () => [binding],
      attachOrderContext: async () => ({
        context: { placed_by_actor_type: "system", placed_by_actor_id: null },
        created: false,
      }),
      extensions: new B2BExtensionRegistry().register({
        id: "checkout-replay-guard",
        authorizeMemberPlacement: unexpected,
        validatePurchase: unexpected,
      }),
    }),
    b2b_company_payment_options: asValue({ assertCartAllowed: unexpected }),
    [Modules.CUSTOMER]: asValue({
      retrieveCustomer: async (id: string) => ({ id }),
    }),
    [Modules.LOCKING]: asValue({
      acquire: async (_key: string, args: { ownerId?: string; expire?: number }) => {
        if (args.ownerId) assert.equal(args.expire, 0, "the full persisted checkout holds non-expiring locks");
        if (args.ownerId) lockOwners.push(args.ownerId);
      },
      release: async () => true,
    }),
    query: asValue({
      graph: async ({ entity }: any) => ({
        data:
          entity === "cart"
            ? [cart]
            : entity === "order_cart"
              ? [{ order_id: "order_a", cart_id: cart.id }]
              : [],
      }),
    }),
    logger: asValue({ info() {}, warn() {}, error() {}, debug() {} }),
  });
  const native = await completeCartWorkflow(container).run({
    input: { id: cart.id },
  });
  assert.equal(native.result.id, "order_a");
  const wrapped = await completeCompanyCartWorkflow(container).run({
    input: { company_id: "company_a", cart_id: cart.id, customer_id: "A" },
  });
  assert.equal(wrapped.result.order_id, "order_a");
  assert.equal(wrapped.result.placed_by_actor_type, "system");
  assert.equal(wrapped.result.placed_by_actor_id, null);
  assert.equal(binding.customer_id, "B");
  assert.deepEqual(publicPayloads, [null]);
  assert.equal(new Set(lockOwners).size, 1);
  assert.equal(lockOwners.length, 4);
  await completeCompanyCartWorkflow(container).run({
    input: { company_id: "company_a", cart_id: cart.id, customer_id: "A" },
  });
  assert.equal(new Set(lockOwners).size, 2);
  assert.equal(lockOwners.length, 8);
});

test("real native completion validates current A with historical B revoked before any order effect", async () => {
  const container = createMedusaContainer();
  const seen: any[] = [];
  const cart = {
    id: "cart_shared",
    customer_id: "B",
    currency_code: "eur",
    total: 10,
    email: "contact@example.test",
    shipping_address: { phone: "+33100000000" },
    items: [{ id: "item_a", quantity: 1 }],
    payment_collection: {
      id: "paycol",
      payment_sessions: [{ id: "payses", status: "captured" }],
    },
  };
  container.register({
    b2b_core: asValue({
      listCheckoutAttempts: async () => [],
      retrieveCompany: async () => ({
        id: "company_a",
        status: "active",
        currency_code: "eur",
      }),
      listBuyers: async ({ customer_id }: any) =>
        customer_id === "A"
          ? [{ company_id: "company_a", customer_id: "A", active: true, role: "member" }]
          : [],
      listCartContexts: async () => [
        { company_id: "company_a", customer_id: "B" },
      ],
      getPurchaseState: async () => ({ state: "open" }),
      getCompanyGroupIds: async () => [],
      extensions: new B2BExtensionRegistry().register({
        id: "checkout-replay",
        authorizeMemberPlacement: async input =>
          input.company_id === "company_a" && input.customer_id === "A" && input.actor.type === "customer" && input.actor.id === "A",
        validatePurchase: async input => {
          seen.push(input);
          throw new Error("native policy refused A");
        },
      }),
    }),
    [Modules.CUSTOMER]: asValue({
      retrieveCustomer: async (id: string) => ({ id }),
    }),
    [Modules.LOCKING]: asValue({
      acquire: async () => {},
      release: async () => true,
    }),
    query: asValue({
      graph: async ({ entity }: any) => ({
        data: entity === "cart" ? [cart] : [],
      }),
    }),
    logger: asValue({ info() {}, warn() {}, error() {}, debug() {} }),
  });
  const { errors } = await withCheckoutActor(
    { company_id: "company_a", cart_id: cart.id, customer_id: "A" },
    container,
    () =>
      completeCartWorkflow(container).run({
        input: { id: cart.id },
        throwOnError: false,
      }),
  );
  assert.match(errors[0].error.message, /native policy refused A/);
  assert.equal(seen.length, 1);
  assert.deepEqual(seen[0].actor, { type: "customer", id: "A" });
  assert.equal(cart.customer_id, "B");
});
