import test from "node:test";
import assert from "node:assert/strict";
import { cancelCompletedCheckoutFlow, compensateCancelledCheckoutFlow } from "../src/lib/cancel-flow";
import { compensateCheckoutFlow, type CheckoutRecord } from "../src/lib/checkout-flow";

/** Financial outcomes of the public saga adapter; not PostgreSQL/locking evidence. */
const fixture = () => {
  let record: CheckoutRecord | null = { id: "checkout_1", request_hash: "hash", account_id: "account_1", cart_id: "cart_1", amount: 100, generation: 1, state: "completed", hold_id: "hold_1", hold_receipt_id: "hold_receipt_1", consume_receipt_id: "consume_1", order_id: "order_1" };
  let balance = 20;
  const ledger = new Map<string, { amount: number; reversed: boolean }>();
  const calls: string[] = [];
  const port = {
    find: async () => record ? { ...record } : null,
    save: async (row: CheckoutRecord) => { record = { ...row }; },
    credit: async ({ amount, ledger_key }: { amount: number; ledger_key: string }) => {
      const existing = ledger.get(ledger_key);
      if (existing?.reversed) throw new Error("compensated key");
      if (!existing) { ledger.set(ledger_key, { amount, reversed: false }); balance += amount; calls.push("credit"); }
      return { receipt_id: ledger_key };
    },
    reverse: async ({ receipt_id }: { receipt_id: string }) => {
      const entry = ledger.get(receipt_id);
      if (!entry || entry.reversed) return;
      entry.reversed = true; balance -= entry.amount; calls.push("reverse");
    },
  };
  return { port, balance: () => balance, calls, set: (value: CheckoutRecord | null) => { record = value; }, row: () => record! };
};

test("full cancellation restores the exact debit once after duplicate delivery", async () => {
  const f = fixture();
  const first = await cancelCompletedCheckoutFlow(f.port, { checkout_id: "checkout_1", order_id: "order_1" });
  const replay = await cancelCompletedCheckoutFlow(f.port, { checkout_id: "checkout_1", order_id: "order_1" });
  assert.deepEqual(replay, first); assert.equal(f.balance(), 120); assert.deepEqual(f.calls, ["credit"]);
});
test("order without a completed credit checkout causes no write", async () => {
  const f = fixture(); f.set(null);
  assert.equal(await cancelCompletedCheckoutFlow(f.port, { checkout_id: "none", order_id: "order_1" }), undefined);
  assert.deepEqual(f.calls, []); assert.equal(f.balance(), 20);
});
test("another order and a merely prepared checkout cannot be refunded", async () => {
  const f = fixture();
  assert.equal(await cancelCompletedCheckoutFlow(f.port, { checkout_id: "checkout_1", order_id: "order_2" }), undefined);
  f.set({ ...f.row(), state: "prepared" });
  assert.equal(await cancelCompletedCheckoutFlow(f.port, { checkout_id: "checkout_1", order_id: "order_1" }), undefined);
  assert.deepEqual(f.calls, []);
});
test("cancellation rollback is exact, idempotent and retry uses a new cancellation generation", async () => {
  const f = fixture(); const input = { checkout_id: "checkout_1", order_id: "order_1" };
  const old = await cancelCompletedCheckoutFlow(f.port, input);
  assert.ok(old, "The completed own checkout must return its cancellation receipt");
  await compensateCancelledCheckoutFlow(f.port, old); await compensateCancelledCheckoutFlow(f.port, old);
  assert.equal(f.balance(), 20);
  const next = await cancelCompletedCheckoutFlow(f.port, input);
  assert.ok(next, "Retrying this completed own checkout must return a new cancellation receipt");
  assert.notEqual(next.ledger_receipt_id, old.ledger_receipt_id); assert.equal(f.balance(), 120);
  await compensateCancelledCheckoutFlow(f.port, old); assert.equal(f.balance(), 120);
});
test("late checkout compensation cannot double-credit an already cancelled order", async () => {
  const f = fixture();
  await cancelCompletedCheckoutFlow(f.port, { checkout_id: "checkout_1", order_id: "order_1" });
  const receipt = { checkout_id: "checkout_1", account_id: "account_1", generation: 1, hold_id: "hold_1", hold_receipt_id: "hold_receipt_1", amount: 100, cart_id: "cart_1" };
  await compensateCheckoutFlow(f.port as any, { receipt });
  assert.equal(f.balance(), 120); assert.equal(f.row().state, "completed");
});
