import { test } from "node:test";
import assert from "node:assert/strict";
import {
  B2BExtensionRegistry,
  type B2BCheckoutPrepareInput,
} from "../src/extensions/index.ts";
import {
  cartItemsPurchaseInput,
  checkoutIdempotencyKey,
  checkoutPrepareInput,
} from "../src/lib/extension-runtime.ts";

const ctx = { container: {} as any };
const input = (): B2BCheckoutPrepareInput => ({
  schema_version: 1,
  operation: "cart.complete",
  commerce_type: "b2b",
  company_id: "A",
  customer_id: "alice",
  actor: { type: "customer", id: "alice" },
  origin: "store",
  cart_id: "cart_1",
  currency_code: "eur",
  region_id: "reg",
  sales_channel_id: "sc",
  email: "a@example.test",
  items: [{ variant_id: "v1", quantity: 1, unit_price: 10 }],
  total: 10,
  credit_lines: [],
  idempotency_key: "manta-checkout:cart_1:native",
} as B2BCheckoutPrepareInput);
const lifecycle = (log: string[], id: string, over: Record<string, unknown> = {}) => ({
  id,
  prepareCheckout: async () => { log.push(`prepare:${id}`); return { hold: id }; },
  completeCheckout: async (i: any) => { log.push(`complete:${id}:${i.receipt.hold}:${i.order_id}`); },
  compensateCheckout: async (i: any) => { log.push(`compensate:${id}:${i.receipt.hold}`); },
  ...over,
});

test("feature descriptor is generic: key, label and optional functions", () => {
  const r = new B2BExtensionRegistry();
  r.register({ id: "credit", feature: { key: "company_credit", label: "Company credit" } } as any);
  assert.throws(() => r.register({ id: "x", feature: { key: "company_credit", label: "Again" } } as any), /already declared/);
  assert.throws(() => r.register({ id: "y", feature: { key: "Bad Key", label: "Y" } } as any), /valid key and label/);
  assert.throws(() => r.register({ id: "z", feature: { key: "z", label: " " } } as any), /valid key and label/);
  assert.throws(() => r.register({ id: "w", feature: { key: "w", label: "W", isEnabled: true } } as any), /valid key and label/);
  assert.equal(r.list().length, 1);
});

test("checkout lifecycle hooks are declared all together or not at all", () => {
  const r = new B2BExtensionRegistry();
  assert.throws(() => r.register({ id: "bank", prepareCheckout: async () => null } as any), /together/);
  r.register(lifecycle([], "bank") as any);
  assert.equal(r.has("prepareCheckout"), true);
});

test("prepare collects serializable receipts; complete commits each with the order id", async () => {
  const log: string[] = [];
  const r = new B2BExtensionRegistry()
    .register(lifecycle(log, "bank", { order: 2 }) as any)
    .register(lifecycle(log, "credit", { order: 1 }) as any)
    .register({ id: "plain" } as any);
  const receipts = await r.prepareCheckout(input(), ctx);
  assert.deepEqual(JSON.parse(JSON.stringify(receipts)), { credit: { hold: "credit" }, bank: { hold: "bank" } });
  await r.completeCheckout(receipts, "order_1", "k", ctx);
  assert.deepEqual(log, ["prepare:credit", "prepare:bank", "complete:credit:credit:order_1", "complete:bank:bank:order_1"]);
});

test("a non-serializable receipt is refused", async () => {
  const r = new B2BExtensionRegistry().register(
    lifecycle([], "bank", { prepareCheckout: async () => ({ at: new Date() }) }) as any,
  );
  await assert.rejects(() => r.prepareCheckout(input(), ctx));
});

test("an installed extension returning no receipt does not participate in settlement", async () => {
  const log: string[] = [];
  const r = new B2BExtensionRegistry().register(
    lifecycle(log, "unused-credit", {
      prepareCheckout: async () => undefined,
    }) as any,
  );
  const receipts = await r.prepareCheckout(input(), ctx);
  assert.deepEqual(receipts, {});
  await r.completeCheckout(receipts, "order_1", "k", ctx);
  await r.compensateCheckout(receipts, "k", ctx);
  assert.deepEqual(log, []);
});

test("a refusal releases receipts already obtained, in reverse order", async () => {
  const log: string[] = [];
  const r = new B2BExtensionRegistry()
    .register(lifecycle(log, "a", { order: 1 }) as any)
    .register(lifecycle(log, "b", { order: 2 }) as any)
    .register(lifecycle(log, "c", { order: 3, prepareCheckout: async () => { throw new Error("no funds"); } }) as any);
  await assert.rejects(() => r.prepareCheckout(input(), ctx), /Refused by extension "c": no funds/);
  assert.deepEqual(log, ["prepare:a", "prepare:b", "compensate:b:b", "compensate:a:a"]);
});

test("compensation attempts every receipt and rethrows the first failure", async () => {
  const log: string[] = [];
  const r = new B2BExtensionRegistry()
    .register(lifecycle(log, "a", { order: 1 }) as any)
    .register(lifecycle(log, "b", { order: 2, compensateCheckout: async () => { throw new Error("b down"); } }) as any);
  await assert.rejects(() => r.compensateCheckout({ a: { hold: "a" }, b: { hold: "b" } }, "k", ctx), /b down/);
  assert.deepEqual(log, ["compensate:a:a"]);
});

test("complete and compensate skip extensions without a receipt", async () => {
  const log: string[] = [];
  const r = new B2BExtensionRegistry().register(lifecycle(log, "a") as any).register(lifecycle(log, "b") as any);
  await r.completeCheckout({ a: { hold: "a" } }, "order_1", "k", ctx);
  await r.compensateCheckout({ b: { hold: "b" } }, "k", ctx);
  assert.deepEqual(log, ["complete:a:a:order_1", "compensate:b:b"]);
});

test("idempotency key is stable per placement and never random", () => {
  assert.equal(checkoutIdempotencyKey({ id: "c1" }), "manta-checkout:c1:native");
  assert.equal(checkoutIdempotencyKey({ id: "c1", metadata: { b2b_placement: "p2" } }), "manta-checkout:c1:p2");
  const prepared = checkoutPrepareInput(
    { id: "c1", credit_lines: [{ id: "cl", reference: "credit", reference_id: "r", amount: "5" }] },
    input(),
  );
  assert.equal(prepared.idempotency_key, "manta-checkout:c1:native");
  assert.deepEqual(prepared.credit_lines, [{ id: "cl", reference: "credit", reference_id: "r", amount: 5 }]);
});

const cart = {
  id: "cart_1", currency_code: "eur", region_id: "reg", sales_channel_id: "sc", email: "a@example.test",
  items: [
    { id: "l1", variant_id: "v1", quantity: 2, unit_price: 10 },
    { id: "l2", variant_id: "v2", quantity: 1, unit_price: 5 },
  ],
};
const company = { company_id: "A", customer_id: "alice" };

test("cart.items.update gives the complete resulting cart for an add", () => {
  const result = cartItemsPurchaseInput(cart, company, [{ variant_id: "v1", quantity: 3 }, { variant_id: "v3", quantity: 1 }]);
  assert.equal(result.operation, "cart.items.update");
  assert.equal(result.total, null);
  assert.deepEqual(result.items, [
    { variant_id: "v1", quantity: 5, unit_price: 10 },
    { variant_id: "v2", quantity: 1, unit_price: 5 },
    { variant_id: "v3", quantity: 1, unit_price: null },
  ]);
  assert.deepEqual(result.proposed_items, [{ variant_id: "v1", quantity: 3 }, { variant_id: "v3", quantity: 1 }]);
});

test("cart.items.update replaces the updated line quantity", () => {
  const result = cartItemsPurchaseInput(cart, company, [{ variant_id: "v2", quantity: 4 }], { line_id: "l2", quantity: 4 });
  assert.deepEqual(result.items, [
    { variant_id: "v1", quantity: 2, unit_price: 10 },
    { variant_id: "v2", quantity: 4, unit_price: 5 },
  ]);
});

test("a zero quantity drops the line from the resulting snapshot", () => {
  const result = cartItemsPurchaseInput(cart, company, [{ variant_id: "v2", quantity: 0 }], { line_id: "l2", quantity: 0 });
  assert.deepEqual(result.items, [{ variant_id: "v1", quantity: 2, unit_price: 10 }]);
});
