import { test } from "node:test";
import assert from "node:assert/strict";
import {
  checkoutIdFor,
  compensateCheckoutFlow,
  completeCheckoutFlow,
  prepareCheckoutFlow,
  validatePrepareInput,
  type CheckoutLedgerPort,
  type CheckoutRecord,
} from "../src/lib/checkout-flow";

/**
 * In-memory port: exercises the state machine only. It is not PostgreSQL
 * evidence and proves nothing about locking or concurrency.
 */
const memoryPort = () => {
  const checkouts = new Map<string, CheckoutRecord>();
  const receipts = new Map<string, { kind: "hold" | "consume"; hold_id: string; compensated: boolean }>();
  const calls: string[] = [];
  let balance = 1000;
  let seq = 0;
  const port: CheckoutLedgerPort = {
    find: async (id) => {
      const row = checkouts.get(id);
      return row ? { ...row } : null;
    },
    save: async (row) => {
      checkouts.set(row.id, { ...row });
    },
    hold: async ({ amount, ledger_key }) => {
      const id = `rcpt:${ledger_key}:hold`;
      const existing = receipts.get(id);
      if (existing) return { hold_id: existing.hold_id, receipt_id: id };
      if (amount > balance) throw new Error("insufficient_company_credit");
      balance -= amount;
      const hold_id = `hold_${++seq}`;
      receipts.set(id, { kind: "hold", hold_id, compensated: false });
      calls.push(`hold:${ledger_key}`);
      return { hold_id, receipt_id: id };
    },
    consume: async ({ hold_id, order_id, ledger_key }) => {
      const id = `rcpt:${ledger_key}:consume:${order_id}`;
      if (!receipts.has(id)) {
        receipts.set(id, { kind: "consume", hold_id, compensated: false });
        calls.push(`consume:${ledger_key}`);
      }
      return { receipt_id: id };
    },
    reverse: async ({ receipt_id }) => {
      const receipt = receipts.get(receipt_id);
      if (!receipt || receipt.compensated) return;
      if (receipt.kind === "hold") {
        const consumed = [...receipts.values()].some((r) => r.kind === "consume" && r.hold_id === receipt.hold_id && !r.compensated);
        if (consumed) throw new Error("Credit hold was already settled");
      }
      receipt.compensated = true;
      calls.push(`reverse:${receipt_id}`);
    },
  };
  return { port, checkouts, calls, balance: () => balance };
};

const request = { account_id: "ccacc_1", cart_id: "cart_1", amount: 40 };
const KEY = "manta-checkout:cart_1:native";
const checkout_id = checkoutIdFor("mantajs.company-credit", KEY);

test("checkout id is stable per extension and key", () => {
  assert.equal(checkoutIdFor("mantajs.company-credit", KEY), checkout_id);
  assert.notEqual(checkoutIdFor("other", KEY), checkout_id);
  assert.match(checkout_id, /^ccchk_[0-9a-f]{40}$/);
});

test("prepare holds once and replays the same receipt", async () => {
  const { port, calls } = memoryPort();
  const first = await prepareCheckoutFlow(port, { checkout_id, ...request, allow_fresh: true });
  assert.deepEqual(first, {
    checkout_id,
    account_id: "ccacc_1",
    generation: 1,
    hold_id: "hold_1",
    hold_receipt_id: `rcpt:checkout:${checkout_id}:g1:hold`,
    amount: 40,
    cart_id: "cart_1",
  });
  const replay = await prepareCheckoutFlow(port, { checkout_id, ...request, allow_fresh: true });
  assert.deepEqual(replay, first);
  assert.deepEqual(calls, [`hold:checkout:${checkout_id}:g1`]);
});

test("complete converts the exact generation and replays for the same order only", async () => {
  const { port, checkouts, calls } = memoryPort();
  const receipt = await prepareCheckoutFlow(port, { checkout_id, ...request, allow_fresh: true });
  await completeCheckoutFlow(port, { receipt, order_id: "order_1" });
  await completeCheckoutFlow(port, { receipt, order_id: "order_1" });
  assert.equal(checkouts.get(checkout_id)?.state, "completed");
  assert.equal(checkouts.get(checkout_id)?.order_id, "order_1");
  assert.equal(calls.filter((c) => c.startsWith("consume")).length, 1);
  await assert.rejects(completeCheckoutFlow(port, { receipt, order_id: "order_2" }), /another order/);
  // A replayed prepare after completion returns the same receipt, no new hold.
  assert.deepEqual(await prepareCheckoutFlow(port, { checkout_id, ...request, allow_fresh: true }), receipt);
});

test("compensate after complete reverses consume before hold, then a retry gets generation 2", async () => {
  const { port, checkouts, calls } = memoryPort();
  const g1 = await prepareCheckoutFlow(port, { checkout_id, ...request, allow_fresh: true });
  await completeCheckoutFlow(port, { receipt: g1, order_id: "order_1" });
  await compensateCheckoutFlow(port, { receipt: g1 });
  const reverses = calls.filter((c) => c.startsWith("reverse"));
  assert.deepEqual(reverses, [
    `reverse:rcpt:checkout:${checkout_id}:g1:consume:order_1`,
    `reverse:rcpt:checkout:${checkout_id}:g1:hold`,
  ]);
  assert.equal(checkouts.get(checkout_id)?.state, "compensated");
  // Idempotent.
  await compensateCheckoutFlow(port, { receipt: g1 });
  assert.equal(calls.filter((c) => c.startsWith("reverse")).length, 2);

  const g2 = await prepareCheckoutFlow(port, { checkout_id, ...request, amount: 25, allow_fresh: false });
  assert.equal(g2.generation, 2);
  assert.equal(g2.amount, 25);
  assert.notEqual(g2.hold_id, g1.hold_id);
  assert.ok(calls.includes(`hold:checkout:${checkout_id}:g2`));

  // A stale generation-1 compensation is a no-op: the generation-2 hold survives.
  await compensateCheckoutFlow(port, { receipt: g1 });
  assert.equal(checkouts.get(checkout_id)?.state, "prepared");
  assert.equal(checkouts.get(checkout_id)?.generation, 2);
  assert.equal(calls.filter((c) => c.startsWith("reverse")).length, 2);
  // A stale generation-1 completion is refused.
  await assert.rejects(completeCheckoutFlow(port, { receipt: g1, order_id: "order_1" }), /generation/);
});

test("compensate of a prepared checkout releases the hold only", async () => {
  const { port, checkouts, calls } = memoryPort();
  const receipt = await prepareCheckoutFlow(port, { checkout_id, ...request, allow_fresh: true });
  await compensateCheckoutFlow(port, { receipt });
  assert.deepEqual(calls.filter((c) => c.startsWith("reverse")), [`reverse:rcpt:checkout:${checkout_id}:g1:hold`]);
  assert.equal(checkouts.get(checkout_id)?.state, "compensated");
  await assert.rejects(completeCheckoutFlow(port, { receipt, order_id: "order_1" }), /compensated/);
});

test("a changed request on a prepared checkout replaces its hold under a new generation", async () => {
  const { port, calls, checkouts } = memoryPort();
  await prepareCheckoutFlow(port, { checkout_id, ...request, allow_fresh: true });
  const next = await prepareCheckoutFlow(port, { checkout_id, ...request, amount: 10, allow_fresh: true });
  assert.equal(next.generation, 2);
  assert.ok(calls.includes(`reverse:rcpt:checkout:${checkout_id}:g1:hold`));
  assert.equal(checkouts.get(checkout_id)?.amount, 10);
});

test("a changed request on a completed checkout is refused", async () => {
  const { port } = memoryPort();
  const receipt = await prepareCheckoutFlow(port, { checkout_id, ...request, allow_fresh: true });
  await completeCheckoutFlow(port, { receipt, order_id: "order_1" });
  await assert.rejects(prepareCheckoutFlow(port, { checkout_id, ...request, amount: 10, allow_fresh: true }), /already settled/);
});

test("feature off refuses a fresh prepare but settles existing checkouts", async () => {
  const { port } = memoryPort();
  await assert.rejects(prepareCheckoutFlow(port, { checkout_id, ...request, allow_fresh: false }), /disabled/);
  const receipt = await prepareCheckoutFlow(port, { checkout_id, ...request, allow_fresh: true });
  assert.deepEqual(await prepareCheckoutFlow(port, { checkout_id, ...request, allow_fresh: false }), receipt);
  await completeCheckoutFlow(port, { receipt, order_id: "order_1" });
  await compensateCheckoutFlow(port, { receipt });
});

test("a failed hold leaves no checkout so a retry is never blocked", async () => {
  const { port, checkouts } = memoryPort();
  await assert.rejects(prepareCheckoutFlow(port, { checkout_id, ...request, amount: 5000, allow_fresh: true }), /insufficient/);
  assert.equal(checkouts.size, 0);
  const receipt = await prepareCheckoutFlow(port, { checkout_id, ...request, allow_fresh: true });
  assert.equal(receipt.generation, 1);
});

test("compensate with an unknown checkout or mismatched receipt is a no-op", async () => {
  const { port, calls } = memoryPort();
  const receipt = await prepareCheckoutFlow(port, { checkout_id, ...request, allow_fresh: true });
  await compensateCheckoutFlow(port, { receipt: { ...receipt, checkout_id: "ccchk_unknown" } });
  await compensateCheckoutFlow(port, { receipt: { ...receipt, hold_receipt_id: "forged" } });
  assert.equal(calls.filter((c) => c.startsWith("reverse")).length, 0);
});

// ------------------------------------------------------------ prepare validation

const account = { id: "ccacc_1", company_id: "comp_1", currency_code: "eur" };
const base = {
  company_id: "comp_1",
  currency_code: "EUR",
  cart_id: "cart_1",
  total: 60,
  credit_lines: [
    { id: "cl_1", reference: "company_credit", reference_id: "ccacc_1", amount: 40 },
    { id: "cl_2", reference: "gift_card", reference_id: "gc_1", amount: 15 },
  ],
};

test("no own line means no receipt; foreign lines are ignored", () => {
  assert.equal(validatePrepareInput({ ...base, credit_lines: [base.credit_lines[1]] }, null), null);
  assert.deepEqual(validatePrepareInput(base, account), { account_id: "ccacc_1", cart_id: "cart_1", amount: 40 });
});

test("prepare validation fails closed", () => {
  assert.throws(() => validatePrepareInput(base, null), /credit account not found/);
  assert.throws(() => validatePrepareInput(base, { ...account, company_id: "comp_2" }), /another company/);
  assert.throws(() => validatePrepareInput(base, { ...account, currency_code: "usd" }), /currency/);
  assert.throws(() => validatePrepareInput({ ...base, company_id: null }, account), /no company/);
  assert.throws(() => validatePrepareInput({ ...base, cart_id: null }, account), /no cart/);
  assert.throws(() => validatePrepareInput({ ...base, total: null }, account), /total/);
  // Native total is already net of credit lines: a negative total means credit exceeds the amount due.
  assert.throws(() => validatePrepareInput({ ...base, total: -1 }, account), /exceeds the amount due/);
  for (const amount of [0, -5, Number.NaN, Number.POSITIVE_INFINITY])
    assert.throws(
      () => validatePrepareInput({ ...base, credit_lines: [{ ...base.credit_lines[0], amount }] }, account),
      /positive/,
    );
  assert.throws(
    () => validatePrepareInput({ ...base, credit_lines: [base.credit_lines[0], { ...base.credit_lines[0], id: "cl_3" }] }, account),
    /more than one/,
  );
  assert.throws(
    () => validatePrepareInput({ ...base, credit_lines: [{ ...base.credit_lines[0], reference_id: null }] }, account),
    /account/,
  );
});

test("amount due allows exact coverage at zero remaining total", () => {
  assert.deepEqual(validatePrepareInput({ ...base, total: 0 }, account), { account_id: "ccacc_1", cart_id: "cart_1", amount: 40 });
});
