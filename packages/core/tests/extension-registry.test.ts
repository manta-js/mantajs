import { test } from "node:test";
import assert from "node:assert/strict";
import { MedusaError } from "@medusajs/framework/utils";
import {
  B2BExtensionRegistry,
  B2B_RESERVED_CONTEXT_KEYS,
  registerB2BExtension,
  type B2BPurchaseInput,
  type B2BCommercialInput,
} from "../src/extensions/index.ts";

const ctx = { container: {} as any };
const purchase = (over: Partial<B2BPurchaseInput> = {}): B2BPurchaseInput => ({
  schema_version: 1,
  operation: "order.create",
  commerce_type: "b2b",
  company_id: "A",
  customer_id: null,
  actor: { type: "user", id: "merchant" },
  origin: "admin",
  cart_id: null,
  currency_code: "eur",
  region_id: "reg",
  sales_channel_id: "sc",
  email: "buyer@example.test",
  items: [{ variant_id: "v1", quantity: 2, unit_price: null }],
  total: null,
  ...over,
});
const commercial = (
  over: Partial<B2BCommercialInput> = {},
): B2BCommercialInput => ({
  schema_version: 1,
  target: "pricing",
  commerce_type: "b2b",
  company_id: "A",
  company_group_ids: ["resellers"],
  customer_id: "alice",
  ...over,
});

test("extensions run in a deterministic order (order, then id), not registration order", async () => {
  const seen: string[] = [];
  const registry = new B2BExtensionRegistry();
  for (const [id, order] of [
    ["zeta", undefined],
    ["late", 10],
    ["alpha", undefined],
    ["early", -5],
  ] as const)
    registry.register({
      id,
      order,
      validatePurchase: () => {
        seen.push(id);
      },
    });
  await registry.validatePurchase(purchase(), ctx);
  assert.deepEqual(seen, ["early", "alpha", "zeta", "late"]);
  assert.deepEqual(
    registry.list().map((e) => e.id),
    ["early", "alpha", "zeta", "late"],
  );
});

test("duplicate or malformed ids are refused explicitly and leave the registry unchanged", () => {
  const registry = new B2BExtensionRegistry();
  registry.register({ id: "credit-limit" });
  assert.throws(
    () => registry.register({ id: "credit-limit" }),
    /credit-limit.*already registered/,
  );
  for (const id of ["", "Bad Id", "../x", 42 as any])
    assert.throws(() => registry.register({ id }), /id/i);
  assert.deepEqual(
    registry.list().map((e) => e.id),
    ["credit-limit"],
  );
});

test("Core-owned commercial keys cannot be claimed and two extensions cannot claim the same key", () => {
  for (const key of [
    "commerce_type",
    "company_id",
    "company_group_ids",
    "company_audience",
    "customer",
    "customer_id",
    "customer_group_id",
    "groups",
    "currency_code",
    "region_id",
    "sales_channel_id",
    "actor",
    "actor_id",
    "actor_type",
    "origin",
  ]) {
    assert.ok(B2B_RESERVED_CONTEXT_KEYS.includes(key), key);
    assert.throws(
      () =>
        new B2BExtensionRegistry().register({
          id: "x",
          commercial_keys: [key],
        }),
      new RegExp(`${key}.*reserved`),
    );
  }
  const registry = new B2BExtensionRegistry();
  registry.register({ id: "tiers", commercial_keys: ["account_tier"] });
  assert.throws(
    () =>
      registry.register({ id: "other", commercial_keys: ["account_tier"] }),
    /account_tier.*tiers/,
  );
  assert.throws(
    () => registry.register({ id: "bad", commercial_keys: ["Not-A-Key"] }),
    /Not-A-Key/,
  );
  assert.deepEqual(
    registry.list().map((e) => e.id),
    ["tiers"],
  );
});

test("two extensions contribute side by side and see the same frozen input", async () => {
  const registry = new B2BExtensionRegistry();
  const seen: B2BCommercialInput[] = [];
  registry.register({
    id: "tiers",
    commercial_keys: ["account_tier"],
    commercialContext: (input) => {
      seen.push(input);
      return input.company_id ? { account_tier: "gold" } : undefined;
    },
  });
  registry.register({
    id: "contracts",
    commercial_keys: ["contract_ids"],
    commercialContext: async (input) => {
      seen.push(input);
      return { contract_ids: ["k1", "k2"] };
    },
  });
  const input = commercial();
  assert.deepEqual(await registry.commercialContext(input, ctx), {
    account_tier: "gold",
    contract_ids: ["k1", "k2"],
  });
  assert.equal(seen.length, 2);
  for (const view of seen) {
    assert.deepEqual(view, input);
    assert.ok(Object.isFrozen(view));
    assert.ok(Object.isFrozen(view.company_group_ids));
    assert.notEqual(view, input);
  }
});

test("contributors cannot override Core keys, return undeclared keys or nested objects", async () => {
  for (const [label, attrs] of [
    ["reserved", { company_id: "B" }],
    ["commerce", { commerce_type: "b2b" }],
    ["undeclared", { other_key: 1 }],
    ["nested", { account_tier: { level: 1 } }],
    ["nested-array", { account_tier: [{ level: 1 }] }],
  ] as const) {
    const registry = new B2BExtensionRegistry();
    registry.register({
      id: "tiers",
      commercial_keys: ["account_tier"],
      commercialContext: () => attrs as any,
    });
    await assert.rejects(
      registry.commercialContext(commercial(), ctx),
      /tiers/,
      label,
    );
  }
});

test("validators receive deeply frozen copies: mutations neither stick nor leak to Core or other extensions", async () => {
  const registry = new B2BExtensionRegistry();
  const views: any[] = [];
  registry.register({
    id: "a-mutator",
    validatePurchase: (input: any) => {
      for (const write of [
        () => (input.company_id = "B"),
        () => (input.commerce_type = "b2c"),
        () => (input.actor.id = "admin"),
        () => (input.items[0].quantity = 999),
        () => input.items.push({ variant_id: "free", quantity: 1 }),
        () => delete input.origin,
      ])
        try {
          write();
        } catch {
          /* frozen in strict mode */
        }
      views.push(input);
    },
  });
  registry.register({
    id: "b-observer",
    validatePurchase: (input) => {
      views.push(input);
    },
  });
  const original = purchase();
  await registry.validatePurchase(original, ctx);
  for (const view of views) {
    assert.equal(view.company_id, "A");
    assert.equal(view.commerce_type, "b2b");
    assert.equal(view.actor.id, "merchant");
    assert.equal(view.origin, "admin");
    assert.deepEqual(view.items, [
      { variant_id: "v1", quantity: 2, unit_price: null },
    ]);
    assert.ok(Object.isFrozen(view.items[0]));
  }
  assert.deepEqual(original, purchase());
});

test("a refusal stops later validators; foreign errors become NOT_ALLOWED naming the extension", async () => {
  const called: string[] = [];
  const registry = new B2BExtensionRegistry();
  registry.register({
    id: "credit-limit",
    validatePurchase: () => {
      called.push("credit-limit");
      throw new Error("credit hold");
    },
  });
  registry.register({
    id: "zz-later",
    validatePurchase: () => {
      called.push("zz-later");
    },
  });
  await assert.rejects(registry.validatePurchase(purchase(), ctx), (e: any) => {
    assert.ok(MedusaError.isMedusaError(e));
    assert.equal(e.type, MedusaError.Types.NOT_ALLOWED);
    assert.match(e.message, /credit-limit/);
    assert.match(e.message, /credit hold/);
    return true;
  });
  assert.deepEqual(called, ["credit-limit"]);

  const typed = new B2BExtensionRegistry();
  typed.register({
    id: "po-number",
    validatePurchase: () => {
      throw new MedusaError(MedusaError.Types.INVALID_DATA, "PO required");
    },
  });
  await assert.rejects(
    typed.validatePurchase(purchase(), ctx),
    (e: any) => e.type === MedusaError.Types.INVALID_DATA && /PO required/.test(e.message),
  );
});

test("a validator return value grants nothing and registration hooks are independent", async () => {
  const registry = new B2BExtensionRegistry();
  registry.register({
    id: "permissive",
    validatePurchase: (() => ({ allowed: true, company_id: "B" })) as any,
    validateRegistration: (input) => {
      if (input.company.name.includes("blocked"))
        throw new Error("name refused");
    },
  });
  assert.equal(await registry.validatePurchase(purchase(), ctx), undefined);
  const registration = {
    schema_version: 1 as const,
    operation: "company.register" as const,
    customer_id: "alice",
    actor: { type: "customer" as const, id: "alice" },
    origin: "store" as const,
    company: { name: "blocked inc", currency_code: "eur", billing_address: {} },
  };
  await assert.rejects(
    registry.validateRegistration(registration, ctx),
    /permissive.*name refused/,
  );
});

test("B2C contributors can add their own attributes but never a Company identity", async () => {
  const registry = new B2BExtensionRegistry();
  registry.register({
    id: "loyalty",
    commercial_keys: ["loyalty_tier"],
    commercialContext: (input) =>
      input.commerce_type === "b2c" ? { loyalty_tier: "silver" } : undefined,
  });
  const b2c = commercial({
    commerce_type: "b2c",
    company_id: null,
    company_group_ids: [],
  });
  assert.deepEqual(await registry.commercialContext(b2c, ctx), {
    loyalty_tier: "silver",
  });
});

test("registerB2BExtension targets the b2b_core module instance of a container, never a global", () => {
  const first = new B2BExtensionRegistry();
  const second = new B2BExtensionRegistry();
  const scope = (registry: B2BExtensionRegistry) =>
    ({
      resolve: (name: string) => {
        assert.equal(name, "b2b_core");
        return { extensions: registry };
      },
    }) as any;
  registerB2BExtension(scope(first), { id: "only-first" });
  assert.deepEqual(
    first.list().map((e) => e.id),
    ["only-first"],
  );
  assert.deepEqual(second.list(), []);
  assert.throws(
    () => registerB2BExtension(scope(first), { id: "only-first" }),
    /already registered/,
  );
});

test("commercial values reject NaN and ±Infinity, including inside arrays", async () => {
  for (const bad of [NaN, Infinity, -Infinity, [1, NaN], [Infinity]]) {
    const registry = new B2BExtensionRegistry().register({
      id: "numbers",
      commercial_keys: ["acme_score"],
      commercialContext: () => ({ acme_score: bad as any }),
    });
    await assert.rejects(
      registry.commercialContext(commercial(), ctx),
      /acme_score.*scalar/,
      String(bad),
    );
  }
  const ok = new B2BExtensionRegistry().register({
    id: "numbers",
    commercial_keys: ["acme_score"],
    commercialContext: () => ({ acme_score: [0, -1.5, 42] }),
  });
  assert.deepEqual(await ok.commercialContext(commercial(), ctx), {
    acme_score: [0, -1.5, 42],
  });
});

test("constructor and prototype are reserved commercial keys", () => {
  for (const key of ["constructor", "prototype"]) {
    assert.ok(B2B_RESERVED_CONTEXT_KEYS.includes(key), key);
    assert.throws(
      () =>
        new B2BExtensionRegistry().register({ id: "x", commercial_keys: [key] }),
      new RegExp(`${key}.*reserved`),
    );
  }
});

test("validateBuyerGrant: two extensions coexist, run in order, first refusal wins on a frozen copy", async () => {
  const calls: string[] = [];
  const registry = new B2BExtensionRegistry()
    .register({
      id: "kyc",
      order: 2,
      validateBuyerGrant: (input) => {
        calls.push("kyc");
        assert.ok(Object.isFrozen(input.customer));
        if (input.customer.email?.endsWith("@blocked.test"))
          throw new Error("domain blocked");
      },
    })
    .register({
      id: "seats",
      order: 1,
      validateBuyerGrant: () => void calls.push("seats"),
    });
  assert.ok(registry.has("validateBuyerGrant"));
  const grant = {
    schema_version: 1 as const,
    operation: "buyer.grant" as const,
    actor: { type: "user" as const, id: "u_1" },
    origin: "admin" as const,
    already_active: false,
    company: { id: "A", name: "Atelier", status: "suspended", currency_code: "eur" },
    customer: { id: "bob", email: "bob@ok.test", has_account: true },
  };
  await registry.validateBuyerGrant(grant, ctx);
  await assert.rejects(
    registry.validateBuyerGrant(
      { ...grant, customer: { ...grant.customer, email: "eve@blocked.test" } },
      ctx,
    ),
    /Refused by extension "kyc": domain blocked/,
  );
  assert.deepEqual(calls, ["seats", "kyc", "seats", "kyc"]);
});
