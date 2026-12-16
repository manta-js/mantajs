import "reflect-metadata";
import assert from "node:assert/strict";
import test from "node:test";
import { B2BExtensionRegistry } from "../src/extensions/registry";
import { asValue } from "@medusajs/framework/awilix";
import { createMedusaContainer, Modules } from "@medusajs/framework/utils";
import {
  createStep,
  createWorkflow,
  StepResponse,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk";
import { checkoutActor, withCheckoutActor } from "../src/lib/checkout-actor";
import { validateNativeCheckoutPurchase } from "../src/lib/extension-runtime";
import { persistedNativeStep } from "../src/workflows/persisted-native-step";

const checked = {
  company_id: "company_a",
  cart_id: "cart_a",
  customer_id: "A",
};
function fixture() {
  const seen: any[] = [];
  const state = { active: true, refuse: false };
  const container = createMedusaContainer();
  const cart = {
    id: "cart_a",
    customer_id: "B",
    currency_code: "eur",
    items: [],
    total: 100,
  };
  container.register({
    b2b_core: asValue({
      retrieveCompany: async (id: string) => ({
        id,
        status: "active",
        currency_code: "eur",
      }),
      listBuyers: async ({ customer_id }: any) =>
        state.active && customer_id === "A"
          ? [{ company_id: "company_a", customer_id: "A", active: true, role: "member" }]
          : [],
      listCartContexts: async () => [
        { company_id: "company_a", customer_id: "B" },
      ],
      extensions: new B2BExtensionRegistry().register({
        id: "checkout-actor",
        authorizeMemberPlacement: async input =>
          input.company_id === "company_a" && input.customer_id === "A" && input.actor.type === "customer" && input.actor.id === "A",
        validatePurchase: async input => {
          seen.push(input);
          if (state.refuse) throw new Error("policy changed");
        },
      }),
    }),
    [Modules.CUSTOMER]: asValue({
      retrieveCustomer: async (id: string) => ({ id }),
    }),
    query: asValue({ graph: async () => ({ data: [cart] }) }),
    logger: asValue({ info() {}, warn() {}, error() {}, debug() {} }),
  });
  return { container, state, seen, cart };
}

test("shared cart keeps B as history but native policies receive current A; async context is isolated", async () => {
  const f = fixture();
  await withCheckoutActor(checked, f.container, async () => {
    await Promise.resolve();
    await validateNativeCheckoutPurchase(f.container, f.cart);
    assert.throws(() => checkoutActor("other", "company_a"), /does not match/);
    assert.throws(() => checkoutActor("cart_a", "other"), /does not match/);
  });
  assert.equal(checkoutActor("cart_a", "company_a"), undefined);
  assert.equal(f.seen[0].customer_id, "A");
  assert.deepEqual(f.seen[0].actor, { type: "customer", id: "A" });
  assert.equal(f.cart.customer_id, "B");
  await assert.rejects(()=>validateNativeCheckoutPurchase(f.container,f.cart),/authenticated.*Buyer/i);
  assert.equal(f.seen.length,1);
});

test("native validation reruns changed policies even with an unchanged cart projection", async () => {
  const f = fixture();
  await withCheckoutActor(checked, f.container, async () => {
    await validateNativeCheckoutPurchase(f.container, f.cart);
    f.state.refuse = true;
    await assert.rejects(
      () => validateNativeCheckoutPurchase(f.container, f.cart),
      /policy changed/,
    );
  });
  assert.equal(f.seen.length, 2);
  assert.ok(f.seen.every((p) => p.actor.id === "A"));
});

// Real Medusa SDK child invocation, mocked module services (no database/server).
const native = createWorkflow(
  "test-checkout-actor-native",
  (input: { id: string }) => {
    const validated = createStep(
      "test-checkout-actor-native-validate",
      async (data: { id: string }, { container }) => {
        assert.deepEqual(Object.keys(data), ["id"]);
        await validateNativeCheckoutPurchase(container, {
          id: data.id,
          customer_id: "B",
          items: [],
        });
        return new StepResponse({ id: "order_a" });
      },
    )(input);
    return new WorkflowResponse(validated);
  },
);
const persisted = persistedNativeStep(native, {
  input: (envelope: { checked: typeof checked }) => ({
    id: envelope.checked.cart_id,
  }),
  invoke: (envelope, container, run) =>
    withCheckoutActor(envelope.checked, container, run),
});
const parent = createWorkflow(
  "test-checkout-actor-parent",
  (input: { checked: typeof checked }) =>
    new WorkflowResponse(persisted(input)),
);
test("SDK persisted adapter reconstructs actor from serialized envelope and rejects revocation on a fresh invocation", async () => {
  const f = fixture();
  const envelope = JSON.parse(JSON.stringify({ checked }));
  const { result } = await parent(f.container).run({ input: envelope });
  assert.equal(result.id, "order_a");
  assert.equal(f.seen[0].actor.id, "A");
  const restored = fixture();
  restored.state.active = false;
  const { errors } = await parent(restored.container).run({
    input: JSON.parse(JSON.stringify(envelope)),
    throwOnError: false,
  });
  assert.match(errors[0].error.message, /Company access is not available/);
  assert.equal(restored.seen.length, 0);
});

test("restored native invocation reacquires both leases with the persisted server owner before checking Buyer", async () => {
  const f = fixture();
  const sequence: string[] = [];
  const service = f.container.resolve<any>("b2b_core");
  const buyers = service.listBuyers;
  service.listBuyers = async (input: any) => {
    sequence.push("buyer");
    return buyers(input);
  };
  f.container.register({
    [Modules.LOCKING]: asValue({
      acquire: async (key: string, args: any) => {
        assert.equal(args.ownerId, "server_attempt_owner");
        assert.equal(args.expire, 0, "a live checkout must not lose its lock to lease expiry");
        sequence.push(key);
      },
    }),
  });
  await withCheckoutActor(
    checked,
    f.container,
    async () => {
      sequence.push("native");
    },
    "server_attempt_owner",
  );
  assert.deepEqual(sequence, [
    "b2b-checkout:cart_a",
    "cart_a",
    "buyer",
    "native",
  ]);
});

test("a Buyer revoked during the native child is rechecked before policies", async () => {
  const f = fixture();
  await withCheckoutActor(checked, f.container, async () => {
    f.state.active = false;
    await assert.rejects(
      () => validateNativeCheckoutPurchase(f.container, f.cart),
      /Company access is not available/,
    );
  });
  assert.equal(f.seen.length, 0);
});

test("a sibling native call cannot inherit the checked actor of a concurrent child", async () => {
  const f = fixture();
  await Promise.all([
    withCheckoutActor(checked, f.container, async () => {
      await new Promise((resolve) => setTimeout(resolve, 5));
      await validateNativeCheckoutPurchase(f.container, f.cart);
    }),
    assert.rejects(()=>validateNativeCheckoutPurchase(f.container, f.cart),/authenticated.*Buyer/i),
  ]);
  assert.equal(f.seen.filter((p) => p.actor.id === "A").length, 1);
  assert.equal(
    f.seen.filter((p) => p.actor.unknown && p.customer_id === null).length,
    0,
  );
});

test("lock contention on a restored checkout refuses before actor validation and native invocation", async () => {
  const f = fixture();
  let entered = false;
  f.container.register({
    [Modules.LOCKING]: asValue({
      acquire: async () => {
        throw new Error("lock held by another attempt");
      },
    }),
  });
  await assert.rejects(
    () =>
      withCheckoutActor(
        checked,
        f.container,
        async () => {
          entered = true;
        },
        "server_attempt_owner",
      ),
    /lock held by another attempt/,
  );
  assert.equal(entered, false);
  assert.equal(f.seen.length, 0);
});
