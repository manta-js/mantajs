import test from "node:test";
import assert from "node:assert/strict";
import { resolveRule, type RuleVersion } from "../src/lib/rule-lists";
const base = {
  company_id: "co_a",
  group_ids: ["g_large", "g_small"],
  kind: "quantity" as const,
  product_id: "prod_a",
};
const rule = (
  value: string | null,
  audience: RuleVersion["audience"] = "all_b2b",
  ids: string[] = [],
): RuleVersion => ({
  rule_key: Math.random().toString(),
  name: "List",
  kind: "quantity",
  product_id: "prod_a",
  currency_code: null,
  audience,
  audience_ids: ids,
  value,
  version: 1,
});
test("no rule quantity1; targeted minimum beats explicit fallback", () => {
  assert.equal(resolveRule(base, []).value, "1");
  assert.equal(
    resolveRule(base, [rule("12", "default"), rule("6")]).value,
    "6",
  );
});
test("lowest applicable group/company list wins, without group size priority", () => {
  assert.equal(
    resolveRule(base, [
      rule("9", "groups", ["g_small"]),
      rule("3", "groups", ["g_large"]),
      rule("6", "companies", ["co_a"]),
    ]).value,
    "3",
  );
  assert.equal(
    resolveRule(base, [rule("2", "companies", ["co_b"]), rule("7", "default")])
      .value,
    "7",
  );
});
test("null inherits; amount0 disables; currency and product isolated", () => {
  assert.equal(
    resolveRule(base, [rule(null), rule("5", "default")]).value,
    "5",
  );
  const amount = {
    ...base,
    kind: "amount" as const,
    product_id: null,
    currency_code: "eur",
  };
  const list = {
    ...rule("0"),
    kind: "amount" as const,
    product_id: null,
    currency_code: "eur",
  };
  assert.equal(resolveRule(amount, []).value, "0");
  assert.equal(
    resolveRule(amount, [list, { ...list, currency_code: "usd", value: "50" }])
      .value,
    "0",
  );
  assert.equal(
    resolveRule(base, [{ ...rule("20"), product_id: "prod_other" }]).value,
    "1",
  );
});
test("latest version per list only, null removes prior targeted value", () => {
  const old = { ...rule("2"), rule_key: "r" };
  assert.equal(
    resolveRule(base, [
      old,
      { ...old, value: null, version: 2 },
      rule("7", "default"),
    ]).value,
    "7",
  );
});
test("malformed quantity cannot disable and invalid lists fail closed", () => {
  assert.throws(() => resolveRule(base, [rule("0")]));
  assert.throws(() => resolveRule(base, [rule("1.5")]));
});
