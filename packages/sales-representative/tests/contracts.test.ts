import assert from "node:assert/strict";
import { test } from "node:test";
import {
  portfolioPredicate,
  anyRepresentativePredicate,
  groupPredicate,
  normalizeFact,
  reportFacts,
} from "../src/portfolio";

test("facts accept native decimal precision and canonicalize trailing zeros", () => {
  const base = {
    name: "order.placed",
    company_id: "company",
    subject_type: "order",
    subject_id: "order",
    dedupe_key: "order",
    occurred_at: "2026-12-03T00:00:00Z",
    representatives: [{ user_id: "bob", name: "Bob" }],
    currency_code: "eur",
  };
  assert.equal(
    normalizeFact({ ...base, amount: "80.000000000000000000" }).amount,
    "80",
  );
  assert.equal(normalizeFact({ ...base, amount: null }).amount, null);
  for (const amount of [
    "NaN",
    "Infinity",
    "-1",
    "1e-10",
    "",
    "0." + "1".repeat(4097),
    12,
    NaN,
    Infinity,
  ]) {
    assert.throws(
      () => normalizeFact({ ...base, amount: amount as any }),
      /Invalid commercial amount/,
    );
  }
});

test("order and refund sums preserve variable precision beyond 12 decimals and safe integers", () => {
  const base = {
    company_id: "company",
    subject_type: "order",
    occurred_at: "2026-12-03T00:00:00Z",
    representatives: [{ user_id: "bob", name: "Bob" }],
    currency_code: "eur",
  };
  const facts = ["order.placed", "order.refunded"].flatMap((name) => [
    normalizeFact({
      ...base,
      name,
      subject_id: `${name}:a`,
      dedupe_key: `${name}:a`,
      amount: "90071992547409931234567890.12345678901234567890",
    }),
    normalizeFact({
      ...base,
      name,
      subject_id: `${name}:b`,
      dedupe_key: `${name}:b`,
      amount: "0.00000000000000000001",
    }),
  ]);
  const report = reportFacts(facts);
  for (const row of [...report.rows, ...report.totals]) {
    assert.equal(
      row.orders_total,
      "90071992547409931234567890.12345678901234567891",
    );
    assert.equal(
      row.refunds_total,
      "90071992547409931234567890.12345678901234567891",
    );
  }
});

test("portfolio predicate is relational and an empty portfolio never means all", () => {
  const empty = portfolioPredicate("company.id", []);
  assert.equal(empty.sql, "false");
  const scoped = portfolioPredicate("company.id", ["alice", "alice"]);
  assert.match(scoped.sql, /exists/i);
  assert.match(scoped.sql, /sales_group_assignment/);
  assert.match(scoped.sql, /sales_assignment/);
  assert.equal(scoped.bindings.filter((v) => v === "alice").length, 2);
  assert.throws(() => portfolioPredicate("id); drop table users", ["alice"]));
});
test("sales attribution preserves all associated people and does not invent an owner", () => {
  const fact = normalizeFact({
    name: "order.placed",
    company_id: "a",
    subject_type: "order",
    subject_id: "o",
    dedupe_key: "o",
    occurred_at: "2026-12-02T12:00:00Z",
    representatives: [
      { user_id: "bob", name: "Bob" },
      { user_id: "alice", name: "Alice" },
      { user_id: "bob", name: "Bob" },
    ],
    currency_code: "eur",
    amount: "19.95",
  });
  assert.equal(fact.representatives.length, 2);
  assert.equal(fact.responsible_user_id, null);
  assert.throws(() =>
    normalizeFact({ ...fact, responsible_user_id: "outsider" }),
  );
});
test("reports count a shared order once globally and never sum currencies", () => {
  const base = {
    name: "order.placed",
    company_id: "a",
    subject_type: "order",
    subject_id: "o",
    dedupe_key: "o",
    occurred_at: "2026-12-02T12:00:00Z",
    representatives: [
      { user_id: "bob", name: "Bob" },
      { user_id: "alice", name: "Alice" },
    ],
    currency_code: "eur",
    amount: "19.95",
  };
  const result = reportFacts([
    normalizeFact(base),
    normalizeFact({
      ...base,
      subject_id: "usd",
      dedupe_key: "usd",
      currency_code: "usd",
      amount: "10",
    }),
  ]);
  assert.equal(
    result.totals.find((t) => t.currency_code === "eur")?.orders_count,
    1,
  );
  assert.equal(
    result.totals.find((t) => t.currency_code === "eur")?.orders_total,
    "19.95",
  );
  assert.equal(
    result.rows.find((r) => r.user_id === "bob" && r.currency_code === "eur")
      ?.orders_count,
    1,
  );
  assert.equal(result.non_additive, true);
});

test("proposal revisions do not multiply unique proposal totals", () => {
  const base = {
    name: "proposition.published",
    company_id: "a",
    subject_type: "proposition",
    subject_id: "proposal",
    dedupe_key: "proposal:1",
    occurred_at: "2026-12-02T12:00:00Z",
    representatives: [{ user_id: "bob", name: "Bob" }],
    currency_code: "eur",
    amount: "19.95",
  };
  const result = reportFacts([
    normalizeFact(base),
    normalizeFact({ ...base, dedupe_key: "proposal:2" }),
  ]);
  assert.equal(result.rows[0].sales_proposals_count, 1);
  assert.equal(result.totals[0].sales_proposals_count, 1);
});
test("historical amounts use exact decimal sums", () => {
  const base = {
    name: "order.placed",
    company_id: "a",
    subject_type: "order",
    subject_id: "a",
    dedupe_key: "a",
    occurred_at: "2026-12-02T12:00:00Z",
    representatives: [{ user_id: "bob", name: "Bob" }],
    currency_code: "eur",
    amount: "0.1",
  };
  const result = reportFacts([
    normalizeFact(base),
    normalizeFact({ ...base, subject_id: "b", dedupe_key: "b", amount: "0.2" }),
  ]);
  assert.equal(result.totals[0].orders_total, "0.3");
});

test("unassigned predicate means no active representative without parameter tricks", () => {
  const predicate = anyRepresentativePredicate("company.id");
  assert.equal(predicate.bindings.length, 0);
  assert.equal(predicate.sql.includes("?"), false);
  assert.match(predicate.sql, /sales_assignment/);
  assert.match(predicate.sql, /sales_group_assignment/);
  assert.match(predicate.sql, /sp.active=true/);
});

test("assigned empty groups do not require a copied company membership", () => {
  const p = groupPredicate("group.id", ["alice"]);
  assert.match(p.sql, /sales_group_assignment/);
  assert.equal(p.sql.includes("company_group_membership"), false);
  assert.deepEqual(p.bindings, ["alice"]);
  assert.equal(groupPredicate("group.id", []).sql, "false");
});

test("responsible attribution separates an explicit seller from shared and unknown facts", () => {
  const base = {
    name: "order.placed",
    company_id: "a",
    subject_type: "order",
    subject_id: "a",
    dedupe_key: "a",
    occurred_at: "2026-12-02T12:00:00Z",
    representatives: [
      { user_id: "bob", name: "Bob" },
      { user_id: "alice", name: "Alice" },
    ],
    currency_code: "eur",
    amount: "19.95",
  };
  const result = reportFacts(
    [
      normalizeFact({ ...base, responsible_user_id: "bob" }),
      normalizeFact({ ...base, subject_id: "b", dedupe_key: "b" }),
      normalizeFact({
        ...base,
        subject_id: "c",
        dedupe_key: "c",
        representatives: [],
      }),
    ],
    "responsible",
  );
  assert.equal(result.rows.find((r) => r.user_id === "bob")?.orders_count, 1);
  assert.equal(
    result.rows.find((r) => r.user_id === "shared")?.orders_count,
    1,
  );
  assert.equal(
    result.rows.find((r) => r.user_id === "unattributed")?.orders_count,
    1,
  );
  assert.equal(
    result.rows.some((r) => r.user_id === "alice"),
    false,
  );
  assert.equal(result.totals[0].orders_count, 3);
  assert.equal(result.non_additive, false);
});

test("a new leased draft validation can replace a compensated attempt without rewriting committed history", async () => {
  const { orderValidationAction } = await import("../src/portfolio.js");
  assert.equal(orderValidationAction(null, "first", false), "create");
  assert.equal(
    orderValidationAction(
      { state: "prepared", payload: { validation_id: "first" } },
      "first",
      true,
    ),
    "keep",
  );
  assert.equal(
    orderValidationAction(
      { state: "prepared", payload: { validation_id: "first" } },
      "second",
      false,
    ),
    "keep",
  );
  assert.equal(
    orderValidationAction(
      { state: "prepared", payload: { validation_id: "first" } },
      "second",
      true,
    ),
    "replace",
  );
  assert.equal(
    orderValidationAction(
      { state: "committed", payload: { validation_id: "first" } },
      "second",
      true,
    ),
    "keep",
  );
});

test("invalid attribution and query inputs report INVALID_DATA rather than an internal server error", () => {
  assert.throws(
    () => portfolioPredicate("unsafe;sql", ["bob"]),
    (error: any) => error.type === "invalid_data",
  );
  assert.throws(
    () =>
      normalizeFact({
        name: "order.placed",
        company_id: "a",
        subject_type: "order",
        subject_id: "a",
        dedupe_key: "a",
        occurred_at: "invalid",
        representatives: [],
      }),
    (error: any) => error.type === "invalid_data",
  );
});
