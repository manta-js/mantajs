import { test } from "node:test";
import assert from "node:assert/strict";
import { money } from "../src/admin/lib/api";

test("report currency formatting retains exact decimal strings beyond Number precision", () => {
  assert.equal(money("9007199254740993.99", "usd"), "$9,007,199,254,740,993.99");
  assert.equal(money("9007199254740993.01", "eur"), "€9,007,199,254,740,993.01");
});
test("report currency formatting preserves ordinary amounts and the empty default", () => {
  assert.equal(money("80.20", "eur"), "€80.20");
  assert.equal(money(null, "eur"), "€0.00");
});
