import { test } from "node:test";
import assert from "node:assert/strict";
import {
  buildSchedule,
  allocateMovements,
  minorUnits,
} from "../src/lib/schedule.ts";
const anchor = "2026-10-28T12:00:00.000Z";
const method = (parts: any[], extra: any = {}) =>
  ({
    code: "card3x",
    label: "Three payments",
    provider_id: "pp_card",
    kind: "immediate",
    terms: {
      confirmation: "authorization",
      release: "paid",
      installments: parts,
      ...extra,
    },
  }) as any;
const part = (
  code: string,
  share = 1,
  due: any = { event: "confirmation", days: 0 },
) => ({ code, share, due });
test("three equal installments preserve exact EUR/JPY/BHD totals and remainder on last", () => {
  for (const [currency, total, expected] of [
    ["eur", 100, [33.33, 33.33, 33.34]],
    ["jpy", 1000, [333, 333, 334]],
    ["bhd", "1.000", [0.333, 0.333, 0.334]],
  ] as const) {
    const s = buildSchedule(
      method([part("a"), part("b"), part("c")]),
      total,
      currency,
      anchor,
    );
    assert.deepEqual(
      s.installments.map((i) => i.amount),
      expected,
    );
  }
});
test("fixed deposit and arbitrary shares support mixed providers and event anchored net days", () => {
  const s = buildSchedule(
    method([
      { code: "deposit", amount: "30", due: { event: "confirmation" } },
      {
        ...part("balance", 1, { event: "shipment", days: 30 }),
        provider_id: "pp_bank",
      },
    ]),
    100,
    "eur",
    anchor,
  );
  assert.equal(s.amount_due_now, 30);
  assert.equal(s.installments[1].amount, 70);
  assert.equal(s.installments[1].due_at, null);
  assert.equal(s.installments[1].provider_id, "pp_bank");
  const net = buildSchedule(
    method([part("net", 1, { event: "confirmation", days: 30 })], {
      confirmation: "commitment",
    }),
    500,
    "eur",
    anchor,
  );
  assert.equal(net.amount_due_now, 0);
  assert.equal(net.installments[0].due_at, "2026-11-27T12:00:00.000Z");
});
test("legacy immediate/deferred policies retain full total without terms", () => {
  const m = {
    code: "bank_transfer",
    label: "Bank",
    provider_id: "pp_bank",
    kind: "deferred",
  } as any;
  assert.equal(buildSchedule(m, 500, "eur", anchor).confirmation, "commitment");
  assert.equal(
    buildSchedule({ ...m, kind: "immediate" }, 500, "eur", anchor)
      .amount_due_now,
    500,
  );
});
test("invalid totals precision, schedules, duplicate installment codes and restrictions fail", () => {
  for (const m of [
    method([part("a"), part("a")]),
    method([{ code: "a", amount: 101, due: { event: "confirmation" } }]),
    method([part("a", 0)]),
    method([part("a")], { currency_codes: ["usd"] }),
    method([part("a")], { max_total: 50 }),
  ])
    assert.throws(() => buildSchedule(m, 100, "eur", anchor));
  assert.throws(() => minorUnits("1.001", "eur"));
  assert.throws(() => buildSchedule(method([part("a")]), 1, "xxx", anchor));
});
test("native financial movement ids deduplicate partial 200/500 then 300 and refund", () => {
  const due = [{ code: "one", amount: 500 }];
  const capture = {
    id: "cap1",
    kind: "capture",
    amount: 200,
    installment_code: "one",
  };
  assert.equal(
    allocateMovements(due, [capture, capture] as any)[0].remaining,
    300,
  );
  assert.equal(
    allocateMovements(due, [
      capture,
      { ...capture, id: "cap2", amount: 300 },
    ] as any)[0].remaining,
    0,
  );
  assert.equal(
    allocateMovements(due, [
      capture,
      { id: "ref1", kind: "refund", amount: 50, installment_code: "one" },
    ] as any)[0].paid,
    150,
  );
});
test("native tax totals round half up to currency precision while explicit receipt and fixed amounts remain strict", () => {
  const m = method([part("a"), part("b"), part("c")]);
  assert.deepEqual(
    buildSchedule(m, "96.012", "eur", anchor).installments.map((i) => i.amount),
    [32, 32, 32.01],
  );
  assert.equal(buildSchedule(m, "96.015", "eur", anchor).total, 96.02);
  assert.equal(buildSchedule(m, "1000.5", "jpy", anchor).total, 1001);
  assert.equal(buildSchedule(m, "1.2345", "bhd", anchor).total, 1.235);
  assert.throws(() => minorUnits("1.001", "eur"), /precision/);
  assert.throws(
    () =>
      buildSchedule(
        method([
          { code: "fixed", amount: "1.001", due: { event: "confirmation" } },
          part("rest"),
        ]),
        "96.012",
        "eur",
        anchor,
      ),
    /precision/,
  );
});
