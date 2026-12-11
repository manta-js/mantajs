import test from "node:test";
import assert from "node:assert/strict";
import {
  activeHolds,
  applyLedgerEntries,
  ledgerRequestHash,
  receiptIdFor,
} from "../src/lib/ledger";

test("holds reduce available balance; serialized holds cannot overspend (120: 100 then 100)", () => {
  const afterFirst = applyLedgerEntries(120, [{ type: "hold", amount: 100 }]);
  assert.equal(afterFirst, 20);
  assert.throws(
    () => applyLedgerEntries(afterFirst, [{ type: "hold", amount: 100 }]),
    (error: any) => error.code === "insufficient_company_credit",
  );
});

test("consuming a hold is balance neutral and releasing restores availability", () => {
  assert.equal(
    applyLedgerEntries(20, [
      { type: "debit", amount: 100 },
      { type: "hold_release", amount: 100 },
    ]),
    20,
  );
  assert.equal(applyLedgerEntries(20, [{ type: "hold_release", amount: 100 }]), 120);
  assert.equal(applyLedgerEntries(0.1, [{ type: "credit", amount: 0.2 }]), 0.3);
});

test("active holds are tracked per hold id so a stale release never frees a newer hold", () => {
  const transactions = [
    { id: "h1", type: "hold", amount: 50, hold_id: null },
    { id: "r1", type: "hold_release", amount: 50, hold_id: "h1" },
    { id: "h2", type: "hold", amount: 70, hold_id: null },
  ];
  const holds = activeHolds(transactions as any);
  assert.deepEqual([...holds.entries()], [["h2", 70]]);
});

test("replay receipts are deterministic and bound to the full request", () => {
  assert.equal(receiptIdFor("k"), receiptIdFor("k"));
  assert.match(receiptIdFor("k"), /^cclr_[0-9a-f]{64}$/);
  const base = {
    currency_code: "eur",
    entries: [{ type: "hold" as const, amount: 10, reference_type: "cart", reference_id: "cart_1" }],
  };
  assert.equal(ledgerRequestHash(base), ledgerRequestHash(structuredClone(base)));
  assert.notEqual(
    ledgerRequestHash(base),
    ledgerRequestHash({ ...base, entries: [{ ...base.entries[0], amount: 11 }] }),
  );
  assert.notEqual(
    ledgerRequestHash(base),
    ledgerRequestHash({ ...base, entries: [{ ...base.entries[0], reference_id: "cart_2" }] }),
  );
});
