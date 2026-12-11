import { test } from "node:test";
import assert from "node:assert/strict";
import {
  cartPricingHook,
  cartPromotionHook,
  orderPricingHook,
  orderPromotionHook,
  shippingListPricingHook,
} from "../src/lib/commercial-hooks.ts";
import {
  B2BExtensionRegistry,
  type B2BCommercialInput,
} from "../src/extensions/index.ts";

/** Fake request scope: one Company cart/order (A) and one personal cart/order. */
function scope(registry?: B2BExtensionRegistry) {
  const customer = { id: "alice", groups: [{ id: "vip" }] };
  const carts: Record<string, any> = {
    cart_b2b: {
      id: "cart_b2b",
      currency_code: "eur",
      sales_channel_id: "sc",
      metadata: {},
      customer,
    },
    cart_b2c: {
      id: "cart_b2c",
      currency_code: "eur",
      sales_channel_id: "sc",
      metadata: {},
      customer,
    },
  };
  const orders: Record<string, any> = {
    order_b2b: {
      id: "order_b2b",
      currency_code: "eur",
      sales_channel_id: "sc",
      metadata: {},
      customer,
    },
    order_b2c: {
      id: "order_b2c",
      currency_code: "eur",
      sales_channel_id: "sc",
      metadata: {},
      customer,
    },
  };
  const services: Record<string, any> = {
    b2b_core: {
      ...(registry ? { extensions: registry } : {}),
      listCartContexts: async ({ cart_id }: any) =>
        cart_id === "cart_b2b" ? [{ company_id: "A", customer_id: "alice" }] : [],
      listOrderContexts: async ({ order_id }: any) =>
        order_id === "order_b2b" ? [{ company_id: "A", customer_id: "alice" }] : [],
      retrieveCompany: async (id: string) => ({
        id,
        status: "active",
        currency_code: "eur",
      }),
      getCompanyGroupIds: async () => ["resellers"],
    },
    query: {
      graph: async ({ entity, filters }: any) => ({
        data: [entity === "cart" ? carts[filters.id] : orders[filters.id]],
      }),
    },
  };
  return { container: { resolve: (key: string) => services[key] } };
}

const output = (response: any) => response.output;

function recording() {
  const seen: B2BCommercialInput[] = [];
  const registry = new B2BExtensionRegistry()
    .register({
      id: "tiers",
      commercial_keys: ["account_tier"],
      commercialContext: (input) => {
        seen.push(input);
        return input.company_id ? { account_tier: "gold" } : undefined;
      },
    })
    .register({
      id: "loyalty",
      commercial_keys: ["loyalty_tier"],
      commercialContext: (input) =>
        input.commerce_type === "b2c" ? { loyalty_tier: "silver" } : undefined,
    });
  return { registry, seen };
}

const strip = ({ target: _target, ...rest }: B2BCommercialInput) => rest;

test("cart price and promotion paths give extensions the same input and merge their attributes beside Core keys", async () => {
  const { registry, seen } = recording();
  const s = scope(registry);
  const cart = { id: "cart_b2b", customer: { id: "alice", groups: [{ id: "vip" }] }, metadata: {} };
  const price = output(await cartPricingHook({ cart }, s));
  const promotion = output(await cartPromotionHook({ cart }, s));
  assert.deepEqual(
    seen.map((input) => input.target),
    ["pricing", "promotion"],
  );
  assert.deepEqual(strip(seen[0]), strip(seen[1]));
  assert.deepEqual(strip(seen[0]), {
    schema_version: 1,
    commerce_type: "b2b",
    company_id: "A",
    company_group_ids: ["resellers"],
    customer_id: "alice",
  });
  for (const context of [price, promotion]) {
    assert.equal(context.account_tier, "gold");
    assert.equal(context.commerce_type, "b2b");
    assert.equal(context.company_id, "A");
    assert.deepEqual(context.company_group_ids, ["resellers"]);
    assert.deepEqual(context.customer.groups, []);
    assert.equal("loyalty_tier" in context, false);
  }
});

test("order price and promotion paths (order edits, drafts) share the same input too", async () => {
  const { registry, seen } = recording();
  const s = scope(registry);
  const order = { id: "order_b2b" };
  const price = output(await orderPricingHook({ order }, s));
  const promotion = output(await orderPromotionHook({ order }, s));
  assert.deepEqual(strip(seen[0]), strip(seen[1]));
  assert.equal(seen[0].company_id, "A");
  assert.equal(seen[0].customer_id, "alice");
  assert.equal(price.account_tier, "gold");
  assert.equal(promotion.account_tier, "gold");
});

test("each native hook invocation asks the registry exactly once", async () => {
  const { registry, seen } = recording();
  const s = scope(registry);
  await shippingListPricingHook(
    { cart: { id: "cart_b2b", customer: { id: "alice" } } },
    s,
  );
  assert.equal(seen.length, 1);
  assert.equal(seen[0].target, "pricing");
});

test("B2C paths stay personal: extension attributes are added, no Company identity appears", async () => {
  const { registry, seen } = recording();
  const s = scope(registry);
  const cart = { id: "cart_b2c", customer: { id: "alice", groups: [{ id: "vip" }] }, metadata: {} };
  const price = output(await cartPricingHook({ cart }, s));
  const promotion = output(await cartPromotionHook({ cart }, s));
  const orderPrice = output(await orderPricingHook({ order: { id: "order_b2c" } }, s));
  for (const input of seen) {
    assert.equal(input.commerce_type, "b2c");
    assert.equal(input.company_id, null);
    assert.deepEqual(input.company_group_ids, []);
    assert.equal(input.customer_id, "alice");
  }
  assert.deepEqual(strip(seen[0]), strip(seen[1]));
  for (const context of [price, promotion, orderPrice]) {
    assert.equal(context.commerce_type, "b2c");
    assert.equal(context.loyalty_tier, "silver");
    assert.equal("company_id" in context, false);
    assert.equal("company_group_ids" in context, false);
    assert.equal("account_tier" in context, false);
  }
});

test("a faulty contributor fails the price path loudly instead of silently pricing without it", async () => {
  const registry = new B2BExtensionRegistry().register({
    id: "tiers",
    commercial_keys: ["account_tier"],
    commercialContext: () => ({ company_id: "B" }) as any,
  });
  await assert.rejects(
    cartPricingHook({ cart: { id: "cart_b2b", customer: { id: "alice" } } }, scope(registry)),
    /tiers/,
  );
});

test("without extensions the Core contexts are unchanged", async () => {
  const s = scope();
  const cart = { id: "cart_b2b", customer: { id: "alice", groups: [] }, metadata: {} };
  assert.deepEqual(output(await cartPromotionHook({ cart }, s)), {
    commerce_type: "b2b",
    company_id: "A",
    company_group_ids: ["resellers"],
    company_audience: ["company:A", "group:resellers"],
    customer: { id: "alice", groups: [] },
  });
  assert.deepEqual(
    output(await cartPromotionHook({ cart: { ...cart, id: "cart_b2c" } }, s)),
    { commerce_type: "b2c" },
  );
});

test("extensionRegistry fails closed: resolution errors propagate, only a declared absence means no extension", async () => {
  const { extensionRegistry, validatePurchase } = await import(
    "../src/lib/extension-runtime.ts"
  );
  const broken = {
    hasRegistration: (key: string) => key === "b2b_core",
    resolve: () => {
      throw new Error("b2b_core construction failed: invalid extension option");
    },
  };
  assert.throws(() => extensionRegistry(broken as any), /construction failed/);
  await assert.rejects(
    validatePurchase(broken as any, {} as any),
    /construction failed/,
    "a purchase must not be authorized without its policies",
  );
  // A scope without hasRegistration is resolved directly: errors still propagate.
  assert.throws(
    () =>
      extensionRegistry({
        resolve: () => {
          throw new Error("resolution failed");
        },
      } as any),
    /resolution failed/,
  );
  let resolved = false;
  const absent = {
    hasRegistration: () => false,
    resolve: () => {
      resolved = true;
      throw new Error("must not resolve");
    },
  };
  assert.equal(extensionRegistry(absent as any), undefined);
  assert.equal(resolved, false);
});
