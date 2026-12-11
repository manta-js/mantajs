import test from "node:test";
import assert from "node:assert/strict";
import {
  assertLedgerEntries,
  normalizeCurrency,
  parseManualTransactionInput,
  parseOpenAccountInput,
  parseSelectionInput,
} from "../src/lib/validation";

test("opening balance must be finite and nonnegative; currency is normalized", () => {
  assert.deepEqual(
    parseOpenAccountInput({ company_id: "comp_1", currency_code: "EUR", opening_balance: 0 }),
    { company_id: "comp_1", currency_code: "eur", opening_balance: 0, metadata: null },
  );
  for (const opening_balance of [-1, Number.NaN, Number.POSITIVE_INFINITY, "10", null])
    assert.throws(
      () => parseOpenAccountInput({ company_id: "comp_1", currency_code: "eur", opening_balance }),
      /opening_balance/,
    );
  assert.throws(() => normalizeCurrency("euro"), /currency_code/);
  assert.throws(
    () => parseOpenAccountInput({ company_id: "", currency_code: "eur", opening_balance: 1 }),
    /company_id/,
  );
  assert.throws(
    () => parseOpenAccountInput({ company_id: "comp_1", currency_code: "eur", opening_balance: 1, balance: 9 }),
    /Unknown field/,
  );
});

test("manual movements are explicit credit or debit with optimistic balance and replay key", () => {
  assert.deepEqual(
    parseManualTransactionInput({
      type: "credit",
      amount: 25.5,
      expected_balance: 100,
      idempotency_key: "admin-ui-1",
      description: "Goodwill",
    }),
    {
      type: "credit",
      amount: 25.5,
      expected_balance: 100,
      idempotency_key: "admin-ui-1",
      description: "Goodwill",
    },
  );
  const base = { amount: 1, expected_balance: 0, idempotency_key: "k" };
  for (const type of ["hold", "hold_release", "refund", undefined])
    assert.throws(() => parseManualTransactionInput({ ...base, type }), /type/);
  for (const amount of [0, -5, Number.NaN, Number.POSITIVE_INFINITY, "5"])
    assert.throws(() => parseManualTransactionInput({ ...base, type: "debit", amount }), /amount/);
  assert.throws(
    () => parseManualTransactionInput({ type: "debit", amount: 1, idempotency_key: "k" }),
    /expected_balance/,
  );
  assert.throws(
    () => parseManualTransactionInput({ type: "debit", amount: 1, expected_balance: 0 }),
    /idempotency_key/,
  );
});

test("service boundary refuses unknown types and non positive amounts for every ledger entry", () => {
  assert.doesNotThrow(() =>
    assertLedgerEntries([
      { type: "credit", amount: 1 },
      { type: "debit", amount: 1 },
      { type: "hold", amount: 1 },
      { type: "hold_release", amount: 0.01 },
    ]),
  );
  assert.throws(() => assertLedgerEntries([]), /empty/);
  assert.throws(() => assertLedgerEntries([{ type: "bonus", amount: 1 } as any]), /type/);
  for (const amount of [0, -1, Number.NaN, Number.POSITIVE_INFINITY])
    assert.throws(() => assertLedgerEntries([{ type: "hold", amount }]), /positive/);
});

test("cart selection accepts only an optional positive amount", () => {
  assert.deepEqual(parseSelectionInput({}), { amount: undefined });
  assert.deepEqual(parseSelectionInput({ amount: 40 }), { amount: 40 });
  for (const amount of [0, -1, Number.NaN, "40"])
    assert.throws(() => parseSelectionInput({ amount }), /amount/);
  assert.throws(() => parseSelectionInput({ amount: 1, account_id: "x" }), /Unknown field/);
});
